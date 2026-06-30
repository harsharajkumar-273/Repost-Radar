import { Devvit } from '@devvit/public-api';
import type { DuplicatePair } from './storage.js';

function similarityColor(s: number): string {
  if (s >= 0.8) return '#e53e3e';   // high — red
  if (s >= 0.6) return '#dd6b20';   // medium — orange
  return '#d69e2e';                  // low — yellow
}

function similarityLabel(s: number): string {
  if (s >= 0.8) return 'Very High';
  if (s >= 0.6) return 'High';
  if (s >= 0.4) return 'Moderate';
  return 'Low';
}

function timeAgo(ts: number): string {
  const seconds = Math.floor((Date.now() - ts) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

// Single duplicate pair card
export function PairCard({
  pair,
  onDismiss,
  onRemoveDuplicate,
}: {
  key?: string;
  pair: DuplicatePair;
  onDismiss: () => void;
  onRemoveDuplicate: () => void;
}): JSX.Element {
  const color = similarityColor(pair.similarity);
  const pct = `${Math.round(pair.similarity * 100)}%`;

  return (
    <vstack
      gap="small"
      padding="medium"
      backgroundColor="white"
      cornerRadius="medium"
      border="thin"
      borderColor="#e2e8f0"
    >
      {/* Header row */}
      <hstack alignment="middle" gap="small">
        <text
          size="xsmall"
          weight="bold"
          color={color}
          style="metadata"
        >
          {pct} MATCH — {similarityLabel(pair.similarity)}
        </text>
        <spacer grow />
        <text size="xsmall" color="#a0aec0">
          {timeAgo(pair.detectedAt)}
        </text>
      </hstack>

      {/* Original post */}
      <vstack gap="none" backgroundColor="#f0fff4" cornerRadius="small" padding="small">
        <text size="xsmall" color="#2f855a" weight="bold">ORIGINAL</text>
        <text size="small" color="#2d3748" wrap>
          {pair.originalTitle.length > 80
            ? pair.originalTitle.slice(0, 80) + '…'
            : pair.originalTitle}
        </text>
        <text size="xsmall" color="#718096">{pair.originalPermalink}</text>
      </vstack>

      {/* Duplicate post */}
      <vstack gap="none" backgroundColor="#fff5f5" cornerRadius="small" padding="small">
        <text size="xsmall" color="#c53030" weight="bold">POSSIBLE DUPLICATE</text>
        <text size="small" color="#2d3748" wrap>
          {pair.duplicateTitle.length > 80
            ? pair.duplicateTitle.slice(0, 80) + '…'
            : pair.duplicateTitle}
        </text>
        <text size="xsmall" color="#718096">{pair.duplicatePermalink}</text>
      </vstack>

      {/* Actions */}
      <hstack gap="small" alignment="middle">
        <button size="small" appearance="destructive" onPress={onRemoveDuplicate}>
          Remove Duplicate
        </button>
        <button size="small" appearance="secondary" onPress={onDismiss}>
          Dismiss (False Positive)
        </button>
      </hstack>
    </vstack>
  );
}

// Empty state
export function EmptyState(): JSX.Element {
  return (
    <vstack alignment="middle center" grow gap="medium" padding="large">
      <text size="xxlarge">✅</text>
      <text size="large" weight="bold" color="#2d3748">
        No duplicates detected
      </text>
      <text size="small" color="#718096" alignment="center">
        Repost Radar is actively monitoring new posts.
        Flagged duplicates will appear here.
      </text>
    </vstack>
  );
}

// Dashboard header
export function Header({ count }: { count: number }): JSX.Element {
  return (
    <hstack
      padding="medium"
      backgroundColor="#1a202c"
      alignment="middle"
      gap="small"
    >
      <vstack gap="none">
        <text size="large" weight="bold" color="white">
          Repost Radar
        </text>
        <text size="xsmall" color="#a0aec0">
          MinHash/LSH duplicate detection
        </text>
      </vstack>
      <spacer grow />
      {count > 0 && (
        <vstack
          alignment="middle center"
          backgroundColor="#e53e3e"
          cornerRadius="full"
          padding="small"
          minWidth="32px"
        >
          <text size="small" weight="bold" color="white">
            {count}
          </text>
        </vstack>
      )}
    </hstack>
  );
}

// Similarity legend
export function Legend(): JSX.Element {
  return (
    <hstack gap="medium" padding="small" backgroundColor="#f7fafc">
      {([
        ['#d69e2e', '40–59%', 'Moderate'],
        ['#dd6b20', '60–79%', 'High'],
        ['#e53e3e', '80%+', 'Very High'],
      ] as const).map(([color, range, label]) => (
        <hstack gap="small" alignment="middle">
          <vstack
            width="10px"
            height="10px"
            cornerRadius="full"
            backgroundColor={color}
          />
          <text size="xsmall" color="#4a5568">
            {range} {label}
          </text>
        </hstack>
      ))}
    </hstack>
  );
}
