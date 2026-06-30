import { Devvit, useState, useAsync } from '@devvit/public-api';
import type { JSONValue } from '@devvit/public-api';
import { computePostSignature } from './minhash.js';
import {
  indexPost,
  findDuplicates,
  saveDuplicatePair,
  getActivePairs,
  dismissPair,
  type DuplicatePair,
} from './storage.js';
import { PairCard, Header, EmptyState, Legend } from './ui.js';

Devvit.configure({
  redditAPI: true,
  redis: true,
});

// ── Trigger: fires on every new post submission ──────────────────────────────

Devvit.addTrigger({
  event: 'PostSubmit',
  async onEvent(event, context) {
    const { post, author, subreddit } = event;
    if (!post || !subreddit) return;

    const title = post.title ?? '';
    const body = post.selftext ?? '';

    // Skip very short posts — not enough shingles for reliable detection
    if ((title + ' ' + body).split(' ').filter(Boolean).length < 6) return;

    const signature = computePostSignature(title, body);
    const permalink = `https://reddit.com/r/${subreddit.name}/comments/${post.id}`;

    const meta = {
      postId: post.id,
      title,
      permalink,
      authorName: author?.name ?? 'unknown',
      createdAt: post.createdAt,
    };

    // Check BEFORE indexing so we don't match against ourselves
    const pairs = await findDuplicates(context.redis, meta, signature);

    // Index the post into LSH buckets for future lookups
    await indexPost(context.redis, meta, signature);

    for (const pair of pairs) {
      await saveDuplicatePair(context.redis, pair);

      // Send modmail alert
      try {
        await context.reddit.sendPrivateMessageAsSubreddit({
          fromSubredditName: subreddit.name,
          to: `r/${subreddit.name}`,
          subject: `[Repost Radar] Possible duplicate detected (${Math.round(pair.similarity * 100)}% match)`,
          text: [
            `**Repost Radar** flagged a possible duplicate post.\n`,
            `**Original:** ${pair.originalTitle}`,
            `${pair.originalPermalink}\n`,
            `**Possible Duplicate:** ${pair.duplicateTitle}`,
            `${pair.duplicatePermalink}\n`,
            `Similarity score: **${Math.round(pair.similarity * 100)}%**\n`,
            `Open the Repost Radar dashboard to take action.`,
          ].join('\n'),
        });
      } catch {
        // Modmail failure is non-fatal
      }
    }
  },
});

// ── Custom Post: Mod Dashboard ────────────────────────────────────────────────

Devvit.addCustomPostType({
  name: 'Repost Radar Dashboard',
  height: 'tall',
  render(context) {
    const [page, setPage] = useState(0);
    const PAGE_SIZE = 5;

    const { data: rawPairs, loading, error } = useAsync<JSONValue>(async () => {
      const pairs = await getActivePairs(context.redis);
      return pairs as unknown as JSONValue;
    });

    const activePairs = (rawPairs as DuplicatePair[] | null) ?? [];
    const totalPages = Math.ceil(activePairs.length / PAGE_SIZE);
    const pagePairs = activePairs.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

    if (loading) {
      return (
        <vstack alignment="middle center" grow>
          <text color="#718096">Loading…</text>
        </vstack>
      );
    }

    if (error) {
      return (
        <vstack alignment="middle center" grow>
          <text color="#e53e3e">Error loading data. Please try again.</text>
        </vstack>
      );
    }

    return (
      <vstack grow>
        <Header count={activePairs.length} />
        <Legend />

        <vstack grow padding="small" gap="small">
          {activePairs.length === 0 ? (
            <EmptyState />
          ) : (
            pagePairs.map((pair, idx) => (
              <PairCard
                key={`pair-${idx}`}
                pair={pair}
                onDismiss={async () => {
                  await dismissPair(
                    context.redis,
                    pair.originalPostId,
                    pair.duplicatePostId
                  );
                  context.ui.showToast('Pair dismissed as false positive.');
                }}
                onRemoveDuplicate={async () => {
                  try {
                    await context.reddit.remove(pair.duplicatePostId, false);
                    await dismissPair(
                      context.redis,
                      pair.originalPostId,
                      pair.duplicatePostId
                    );
                    context.ui.showToast('Duplicate post removed.');
                  } catch {
                    context.ui.showToast('Could not remove post. Check mod permissions.');
                  }
                }}
              />
            ))
          )}
        </vstack>

        {totalPages > 1 && (
          <hstack gap="small" padding="small" alignment="middle center">
            <button
              size="small"
              appearance="secondary"
              disabled={page === 0}
              onPress={() => setPage(page - 1)}
            >
              ← Prev
            </button>
            <text size="small" color="#718096">
              {page + 1} / {totalPages}
            </text>
            <button
              size="small"
              appearance="secondary"
              disabled={page >= totalPages - 1}
              onPress={() => setPage(page + 1)}
            >
              Next →
            </button>
          </hstack>
        )}
      </vstack>
    );
  },
});

// ── Mod Menu: open dashboard or manually scan a post ─────────────────────────

Devvit.addMenuItem({
  label: 'Repost Radar: Open Dashboard',
  location: 'subreddit',
  forUserType: 'moderator',
  async onPress(_event, context) {
    const subreddit = await context.reddit.getCurrentSubreddit();
    const existing = await context.redis.get(`dashboard:${subreddit.id}`);
    if (existing) {
      context.ui.navigateTo(`https://reddit.com/r/${subreddit.name}/comments/${existing}`);
      return;
    }

    const dashPost = await context.reddit.submitPost({
      subredditName: subreddit.name,
      title: 'Repost Radar — Mod Dashboard',
      preview: (
        <vstack alignment="middle center" grow>
          <text>Loading Repost Radar…</text>
        </vstack>
      ),
    });

    await context.redis.set(`dashboard:${subreddit.id}`, dashPost.id, {
      expiration: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    });

    context.ui.navigateTo(dashPost.url);
  },
});

Devvit.addMenuItem({
  label: 'Repost Radar: Check This Post',
  location: 'post',
  forUserType: 'moderator',
  async onPress(event, context) {
    const post = await context.reddit.getPostById(event.targetId);
    const signature = computePostSignature(post.title, post.body ?? '');

    const meta = {
      postId: post.id,
      title: post.title,
      permalink: `https://reddit.com${post.permalink}`,
      authorName: post.authorName ?? 'unknown',
      createdAt: post.createdAt.getTime(),
    };

    const pairs = await findDuplicates(context.redis, meta, signature);

    if (pairs.length === 0) {
      context.ui.showToast('No duplicates found for this post.');
      return;
    }

    for (const pair of pairs) {
      await saveDuplicatePair(context.redis, pair);
    }

    context.ui.showToast(
      `Found ${pairs.length} duplicate${pairs.length > 1 ? 's' : ''}! Check the dashboard.`
    );
  },
});

export default Devvit;
