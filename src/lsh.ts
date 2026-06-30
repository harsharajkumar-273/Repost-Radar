// Locality-Sensitive Hashing (LSH) — bands-and-rows scheme.
// Splits the MinHash signature into BANDS bands of ROWS_PER_BAND rows each.
// Two posts sharing ANY bucket are candidates — probability of detection:
//   P(found) = 1 - (1 - s^r)^b  where s = Jaccard similarity
// With 16 bands × 8 rows: P(0.5 Jaccard) ≈ 0.996, P(0.2 Jaccard) ≈ 0.17
// Tune SIMILARITY_THRESHOLD to balance recall vs. false-positive rate.

import { NUM_HASHES } from './minhash.js';

export const BANDS = 16;
export const ROWS_PER_BAND = NUM_HASHES / BANDS;  // 8
export const SIMILARITY_THRESHOLD = 0.4;

// Returns the Redis key for a given LSH bucket
export function bucketKey(band: number, bucketHash: number): string {
  return `lsh:b${band}:${bucketHash}`;
}

export function signatureKey(postId: string): string {
  return `sig:${postId}`;
}

export function flaggedSetKey(): string {
  return `flagged:pairs`;
}

export function postMetaKey(postId: string): string {
  return `pmeta:${postId}`;
}

// Hashes a band slice into a single bucket identifier
function hashBand(band: number[]): number {
  let h = 1000003;
  for (const v of band) {
    h = ((h * 1000003) ^ v) & 0x7fffffff;
  }
  return h;
}

// Returns all (bandIndex, bucketHash) pairs for a signature
export function getBuckets(signature: number[]): Array<[number, number]> {
  const buckets: Array<[number, number]> = [];
  for (let b = 0; b < BANDS; b++) {
    const start = b * ROWS_PER_BAND;
    const band = signature.slice(start, start + ROWS_PER_BAND);
    buckets.push([b, hashBand(band)]);
  }
  return buckets;
}
