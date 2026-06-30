// MinHash implementation for near-duplicate detection.
// Uses universal hashing: h(x) = (a*x + b) mod p mod NUM_BUCKETS
// Signature dimensionality and shingle size are tunable constants.

export const NUM_HASHES = 128;  // signature vector length
export const SHINGLE_SIZE = 3;  // trigram word shingles
const PRIME = 4294967311;       // first prime > 2^32
const NUM_BUCKETS = 2 ** 32;

// Precomputed (a, b) pairs for each hash function — deterministic across runs
const HASH_PARAMS: Array<[number, number]> = (() => {
  // LCG seeded at 42 for reproducibility
  let seed = 42;
  const lcg = () => {
    seed = (1664525 * seed + 1013904223) & 0xffffffff;
    return seed >>> 0;
  };
  return Array.from({ length: NUM_HASHES }, () => [lcg() | 1, lcg()]);
})();

function hashString(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) & 0xffffffff;
  }
  return h >>> 0;
}

function universalHash(value: number, a: number, b: number): number {
  // Modular arithmetic using BigInt to avoid 32-bit overflow
  const av = BigInt(a) * BigInt(value >>> 0);
  const bv = BigInt(b);
  return Number((av + bv) % BigInt(PRIME) % BigInt(NUM_BUCKETS));
}

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')     // strip URLs
    .replace(/[^a-z0-9\s]/g, ' ')       // strip punctuation
    .replace(/\s+/g, ' ')
    .trim();
}

export function shingle(text: string): Set<number> {
  const words = text.split(' ').filter(Boolean);
  const shingles = new Set<number>();
  for (let i = 0; i <= words.length - SHINGLE_SIZE; i++) {
    const gram = words.slice(i, i + SHINGLE_SIZE).join(' ');
    shingles.add(hashString(gram));
  }
  // Fallback: single-word shingles for very short texts
  if (shingles.size === 0) {
    for (const w of words) shingles.add(hashString(w));
  }
  return shingles;
}

export function computeSignature(shingles: Set<number>): number[] {
  if (shingles.size === 0) return new Array(NUM_HASHES).fill(0);

  return HASH_PARAMS.map(([a, b]) => {
    let minVal = Infinity;
    for (const s of shingles) {
      const h = universalHash(s, a, b);
      if (h < minVal) minVal = h;
    }
    return minVal;
  });
}

export function jaccardFromSignatures(sigA: number[], sigB: number[]): number {
  if (sigA.length !== sigB.length || sigA.length === 0) return 0;
  let matches = 0;
  for (let i = 0; i < sigA.length; i++) {
    if (sigA[i] === sigB[i]) matches++;
  }
  return matches / sigA.length;
}

export function computePostSignature(title: string, body: string): number[] {
  const combined = normalize(`${title} ${body}`);
  const shingles = shingle(combined);
  return computeSignature(shingles);
}
