import { createHash } from "node:crypto";

export interface EmbeddingProvider {
  readonly id: string;
  readonly dimensions: number;
  embed(texts: readonly string[]): Promise<number[][]>;
}

const TOKEN_RE = /[\p{L}\p{M}\p{N}]+/gu;

export function tokenizeForSearch(text: string): string[] {
  const matches = text.toLowerCase().normalize("NFKC").match(TOKEN_RE);
  if (!matches) return [];
  return matches.filter((tok) => tok.length >= 2);
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Zero-cost deterministic local embedding provider using signed feature hashing
 * over unigrams and bigrams, L2-normalized. Useful for offline demo mode and tests.
 */
export function createLocalHashEmbeddingProvider(dimensions = 128): EmbeddingProvider {
  const dims = Math.max(16, Math.min(1024, dimensions));

  function embedOne(text: string): number[] {
    const vec = new Float64Array(dims);
    const tokens = tokenizeForSearch(text);
    const features: Array<{ term: string; weight: number }> = [];

    for (let i = 0; i < tokens.length; i += 1) {
      features.push({ term: tokens[i], weight: 1.0 });
      if (i + 1 < tokens.length) {
        features.push({ term: `${tokens[i]}_${tokens[i + 1]}`, weight: 0.6 });
      }
    }

    for (const feature of features) {
      const digest = createHash("sha256").update(feature.term).digest();
      const index = digest.readUInt32BE(0) % dims;
      const sign = (digest[4] & 1) === 0 ? 1 : -1;
      vec[index] += sign * feature.weight;
    }

    let norm = 0;
    for (let i = 0; i < dims; i += 1) {
      norm += vec[i] * vec[i];
    }
    const mag = Math.sqrt(norm);
    const out = new Array<number>(dims);
    for (let i = 0; i < dims; i += 1) {
      out[i] = mag > 0 ? vec[i] / mag : 0;
    }
    return out;
  }

  return {
    id: `local-hash-${dims}`,
    dimensions: dims,
    async embed(texts) {
      return texts.map(embedOne);
    },
  };
}
