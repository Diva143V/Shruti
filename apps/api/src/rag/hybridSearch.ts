import {
  cosineSimilarity,
  createLocalHashEmbeddingProvider,
  type EmbeddingProvider,
  tokenizeForSearch,
} from "./embeddings.js";

export type SearchDocumentKind = "book" | "upload" | "journal" | "passage";

export interface SearchDocument {
  id: string;
  kind: SearchDocumentKind;
  bookId: string;
  title: string;
  subtitle?: string;
  snippet: string;
  page?: number;
  text: string;
}

export interface SearchHit {
  id: string;
  kind: SearchDocumentKind;
  bookId: string;
  title: string;
  subtitle?: string;
  snippet: string;
  page?: number;
  score: number;
  lexicalRank?: number;
  vectorRank?: number;
  matchedBy: "lexical" | "vector" | "hybrid";
}

export interface RankedId {
  id: string;
  score: number;
}

/**
 * Reciprocal Rank Fusion (RRF): combines multiple ranked lists robustly without
 * requiring score calibration across BM25/lexical and vector cosine similarities.
 */
export function reciprocalRankFusion(
  rankings: ReadonlyArray<ReadonlyArray<RankedId>>,
  k = 60
): Map<string, { score: number; ranks: Array<number | undefined> }> {
  const fused = new Map<string, { score: number; ranks: Array<number | undefined> }>();
  const smooth = Math.max(1, k);

  for (let listIdx = 0; listIdx < rankings.length; listIdx += 1) {
    const list = rankings[listIdx];
    for (let rank = 0; rank < list.length; rank += 1) {
      const entry = list[rank];
      let acc = fused.get(entry.id);
      if (!acc) {
        acc = { score: 0, ranks: new Array<number | undefined>(rankings.length).fill(undefined) };
        fused.set(entry.id, acc);
      }
      if (acc.ranks[listIdx] === undefined) {
        acc.ranks[listIdx] = rank + 1;
        acc.score += 1 / (smooth + rank + 1);
      }
    }
  }
  return fused;
}

function scoreLexicalBm25Lite(
  queryTokens: readonly string[],
  docs: readonly SearchDocument[]
): RankedId[] {
  if (queryTokens.length === 0 || docs.length === 0) return [];
  const docTokensList = docs.map((doc) => tokenizeForSearch(`${doc.title} ${doc.text}`));
  const avgLen =
    docTokensList.reduce((sum, toks) => sum + toks.length, 0) / Math.max(1, docTokensList.length);

  const uniqueQuery = [...new Set(queryTokens)];
  const df = new Map<string, number>();
  for (const term of uniqueQuery) {
    let count = 0;
    for (const toks of docTokensList) {
      if (toks.includes(term)) count += 1;
    }
    df.set(term, count);
  }

  const k1 = 1.5;
  const b = 0.75;
  const n = docs.length;
  const ranked: RankedId[] = [];

  for (let i = 0; i < docs.length; i += 1) {
    const toks = docTokensList[i];
    if (toks.length === 0) continue;
    const tf = new Map<string, number>();
    for (const tok of toks) tf.set(tok, (tf.get(tok) ?? 0) + 1);

    let score = 0;
    for (const term of uniqueQuery) {
      const termFreq = tf.get(term) ?? 0;
      if (termFreq === 0) continue;
      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + (n - docFreq + 0.5) / (docFreq + 0.5));
      const denom = termFreq + k1 * (1 - b + b * (toks.length / Math.max(1, avgLen)));
      score += idf * ((termFreq * (k1 + 1)) / denom);
    }

    if (score > 0) {
      // Mild boost when title directly contains a query term.
      const titleLower = docs[i].title.toLowerCase();
      for (const term of uniqueQuery) {
        if (titleLower.includes(term)) score += 0.35;
      }
      ranked.push({ id: docs[i].id, score });
    }
  }

  ranked.sort((a, bItem) => bItem.score - a.score);
  return ranked;
}

export interface HybridSearchOptions {
  limit?: number;
  rrfK?: number;
  minVectorScore?: number;
  precomputedEmbeddings?: ReadonlyMap<string, readonly number[]>;
}

export function createHybridRetriever(
  embeddingProvider: EmbeddingProvider = createLocalHashEmbeddingProvider(128)
) {
  return {
    providerId: embeddingProvider.id,
    async embedDocuments(documents: readonly SearchDocument[]): Promise<Map<string, number[]>> {
      if (documents.length === 0) return new Map();
      const vectors = await embeddingProvider.embed(
        documents.map((doc) => `${doc.title}\n${doc.text}`)
      );
      const map = new Map<string, number[]>();
      for (let i = 0; i < documents.length; i += 1) {
        map.set(documents[i].id, vectors[i] ?? []);
      }
      return map;
    },
    async search(
      query: string,
      documents: readonly SearchDocument[],
      options: HybridSearchOptions = {}
    ): Promise<SearchHit[]> {
      const cleaned = query.trim();
      if (!cleaned || documents.length === 0) return [];
      const limit = Math.max(1, Math.min(50, options.limit ?? 12));
      const rrfK = options.rrfK ?? 60;
      const minVectorScore = options.minVectorScore ?? 0.08;

      const queryTokens = tokenizeForSearch(cleaned);
      const lexicalRanked = scoreLexicalBm25Lite(queryTokens, documents);

      const precomputed = options.precomputedEmbeddings;
      const uncachedTexts: string[] = [];
      const uncachedIds: string[] = [];
      for (const doc of documents) {
        if (!precomputed?.has(doc.id)) {
          uncachedIds.push(doc.id);
          uncachedTexts.push(`${doc.title}\n${doc.text}`);
        }
      }
      const embeddings = await embeddingProvider.embed([cleaned, ...uncachedTexts]);
      const queryVec = embeddings[0] ?? [];
      const freshById = new Map<string, readonly number[]>();
      for (let i = 0; i < uncachedIds.length; i += 1) {
        freshById.set(uncachedIds[i], embeddings[i + 1] ?? []);
      }
      const vectorRanked: RankedId[] = [];
      for (let i = 0; i < documents.length; i += 1) {
        const docId = documents[i].id;
        const docVec = precomputed?.get(docId) ?? freshById.get(docId) ?? [];
        const sim = cosineSimilarity(queryVec, docVec);
        if (sim >= minVectorScore) {
          vectorRanked.push({ id: docId, score: sim });
        }
      }
      vectorRanked.sort((a, bItem) => bItem.score - a.score);

      const fused = reciprocalRankFusion([lexicalRanked, vectorRanked], rrfK);
      const byId = new Map(documents.map((doc) => [doc.id, doc]));
      const hits: SearchHit[] = [];

      for (const [id, entry] of fused) {
        const doc = byId.get(id);
        if (!doc) continue;
        const [lexicalRank, vectorRank] = entry.ranks;
        const matchedBy: SearchHit["matchedBy"] =
          lexicalRank !== undefined && vectorRank !== undefined
            ? "hybrid"
            : lexicalRank !== undefined
              ? "lexical"
              : "vector";
        hits.push({
          id: doc.id,
          kind: doc.kind,
          bookId: doc.bookId,
          title: doc.title,
          subtitle: doc.subtitle,
          snippet: doc.snippet,
          page: doc.page,
          score: Number(entry.score.toFixed(6)),
          lexicalRank,
          vectorRank,
          matchedBy,
        });
      }

      hits.sort((a, bItem) => bItem.score - a.score);
      return hits.slice(0, limit);
    },
  };
}
