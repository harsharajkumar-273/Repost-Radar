// Redis storage layer — all keys scoped to avoid collisions with other apps.
// TTL of 30 days keeps the index from growing unbounded.

import type { RedisClient } from '@devvit/public-api';
import {
  getBuckets,
  bucketKey,
  signatureKey,
  postMetaKey,
  flaggedSetKey,
  SIMILARITY_THRESHOLD,
} from './lsh.js';
import { jaccardFromSignatures } from './minhash.js';

const SIG_TTL_SECONDS = 60 * 60 * 24 * 30;  // 30 days
const MAX_BUCKET_SCAN = 50;                   // cap candidates per post
const MAX_FLAGGED_PAIRS = 500;                // capped sorted set

function ttlDate(): Date {
  return new Date(Date.now() + SIG_TTL_SECONDS * 1000);
}

export interface PostMeta {
  postId: string;
  title: string;
  permalink: string;
  authorName: string;
  createdAt: number;
}

export interface DuplicatePair {
  [key: string]: string | number | boolean;
  originalPostId: string;
  duplicatePostId: string;
  similarity: number;
  originalTitle: string;
  duplicateTitle: string;
  originalPermalink: string;
  duplicatePermalink: string;
  detectedAt: number;
  dismissed: boolean;
}

// Store signature + LSH buckets for a new post
export async function indexPost(
  redis: RedisClient,
  meta: PostMeta,
  signature: number[]
): Promise<void> {
  const expiration = ttlDate();
  const promises: Promise<any>[] = [
    redis.set(signatureKey(meta.postId), JSON.stringify(signature), { expiration }),
    redis.set(postMetaKey(meta.postId), JSON.stringify(meta), { expiration }),
  ];

  const buckets = getBuckets(signature);
  const cutoff = Date.now() - SIG_TTL_SECONDS * 1000;

  for (const [band, hash] of buckets) {
    const key = bucketKey(band, hash);
    // Remove expired records in Sorted Sets to avoid unbounded growth
    promises.push(redis.zRemRangeByScore(key, 0, cutoff));
    promises.push(redis.zAdd(key, { score: Date.now(), member: meta.postId }));
    promises.push(redis.expire(key, SIG_TTL_SECONDS));
  }

  await Promise.all(promises);
}

// Find candidate duplicate postIds via LSH buckets
async function findCandidates(
  redis: RedisClient,
  postId: string,
  signature: number[]
): Promise<Set<string>> {
  const buckets = getBuckets(signature);
  const promises = buckets.map(([band, hash]) => {
    const key = bucketKey(band, hash);
    return redis.zRange(key, 0, MAX_BUCKET_SCAN - 1, { by: 'rank' });
  });

  const results = await Promise.all(promises);
  const candidates = new Set<string>();

  for (const entries of results) {
    for (const entry of entries) {
      if (entry.member !== postId) {
        candidates.add(entry.member);
      }
    }
  }
  return candidates;
}

// Full detection: find candidates, compute exact Jaccard, return matches above threshold
export async function findDuplicates(
  redis: RedisClient,
  newPost: PostMeta,
  newSignature: number[]
): Promise<DuplicatePair[]> {
  const candidates = await findCandidates(redis, newPost.postId, newSignature);
  const candidateIds = Array.from(candidates);
  if (candidateIds.length === 0) return [];

  // Fetch all signatures and metadata in parallel
  const sigPromises = candidateIds.map(id => redis.get(signatureKey(id)));
  const metaPromises = candidateIds.map(id => redis.get(postMetaKey(id)));

  const [sigsRaw, metasRaw] = await Promise.all([
    Promise.all(sigPromises),
    Promise.all(metaPromises),
  ]);

  const pairs: DuplicatePair[] = [];

  for (let i = 0; i < candidateIds.length; i++) {
    const rawSig = sigsRaw[i];
    const rawMeta = metasRaw[i];
    if (!rawSig || !rawMeta) continue;

    const candidateSig: number[] = JSON.parse(rawSig);
    const similarity = jaccardFromSignatures(newSignature, candidateSig);

    if (similarity >= SIMILARITY_THRESHOLD) {
      const candidateMeta: PostMeta = JSON.parse(rawMeta);

      // Always list chronologically older post as original
      const [original, duplicate] =
        candidateMeta.createdAt < newPost.createdAt
          ? [candidateMeta, newPost]
          : [newPost, candidateMeta];

      pairs.push({
        originalPostId: original.postId,
        duplicatePostId: duplicate.postId,
        similarity: Math.round(similarity * 1000) / 1000,
        originalTitle: original.title,
        duplicateTitle: duplicate.title,
        originalPermalink: original.permalink,
        duplicatePermalink: duplicate.permalink,
        detectedAt: Date.now(),
        dismissed: false,
      });
    }
  }
  return pairs;
}

// Persist a detected pair to the sorted set (scored by detection time)
export async function saveDuplicatePair(
  redis: RedisClient,
  pair: DuplicatePair
): Promise<void> {
  const key = flaggedSetKey();
  const pairKey = `${pair.originalPostId}::${pair.duplicatePostId}`;
  await redis.zAdd(key, { score: pair.detectedAt, member: pairKey });
  await redis.set(`pair:${pairKey}`, JSON.stringify(pair), { expiration: ttlDate() });

  // Trim to MAX_FLAGGED_PAIRS (keep most recent)
  const total = await redis.zCard(key);
  if (total > MAX_FLAGGED_PAIRS) {
    await redis.zRemRangeByRank(key, 0, total - MAX_FLAGGED_PAIRS - 1);
  }
}

// Fetch all active (non-dismissed) pairs, most recent first
export async function getActivePairs(redis: RedisClient): Promise<DuplicatePair[]> {
  const key = flaggedSetKey();
  const entries = await redis.zRange(key, 0, -1, { by: 'rank', reverse: true });
  const pairs: DuplicatePair[] = [];

  for (const entry of entries) {
    const raw = await redis.get(`pair:${entry.member}`);
    if (!raw) continue;
    const pair: DuplicatePair = JSON.parse(raw);
    if (!pair.dismissed) pairs.push(pair);
  }
  return pairs;
}

// Mark a pair as dismissed (false positive)
export async function dismissPair(
  redis: RedisClient,
  originalPostId: string,
  duplicatePostId: string
): Promise<void> {
  const pairKey = `${originalPostId}::${duplicatePostId}`;
  const raw = await redis.get(`pair:${pairKey}`);
  if (!raw) return;
  const pair: DuplicatePair = JSON.parse(raw);
  pair.dismissed = true;
  await redis.set(`pair:${pairKey}`, JSON.stringify(pair), { expiration: ttlDate() });
}
