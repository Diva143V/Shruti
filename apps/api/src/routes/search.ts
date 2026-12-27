import { Router } from "express";
import { books } from "../books.js";
import type { JournalStore } from "../journalStore.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { createHybridRetriever, type SearchDocument } from "../rag/hybridSearch.js";
import { getUpload, listUploads } from "../uploads.js";

function truncateSnippet(text: string, maxLen = 190): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 1).trimEnd()}…`;
}

export function createSearchRouter(options: { journalStore: JournalStore; limiter: RateLimiter }) {
  const router = Router();
  const { journalStore, limiter } = options;
  const retriever = createHybridRetriever();
  const catalogDocs: SearchDocument[] = books.map((book) => {
    const evidenceText = (book.evidence ?? []).map((e) => e.paraphrase).join(" ");
    const claimText = (book.claims ?? []).map((c) => c.statement).join(" ");
    const keywords = (book.keyterms ?? []).join(" ");
    return {
      id: `book:${book.id}`,
      kind: "book",
      bookId: book.id,
      title: book.title,
      subtitle: `${book.author} · ${book.genre}`,
      snippet: truncateSnippet(book.thesis || book.reference || ""),
      text: `${book.author} ${book.genre} ${book.thesis} ${book.reference} ${keywords} ${claimText} ${evidenceText}`,
    };
  });
  let catalogEmbeddingsPromise: Promise<Map<string, number[]>> | null = null;
  const getCatalogEmbeddings = () => {
    if (!catalogEmbeddingsPromise) {
      catalogEmbeddingsPromise = retriever.embedDocuments(catalogDocs);
    }
    return catalogEmbeddingsPromise;
  };

  router.get("/search", limiter.rateLimit(60, "hybrid-search"), async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q) {
      res.json({ query: "", hits: [], provider: retriever.providerId });
      return;
    }
    if (q.length > 240) {
      res.status(400).json({ error: "Search query must be 240 characters or fewer." });
      return;
    }
    const rawLimit =
      typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 12;
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(30, rawLimit)) : 12;
    const bookIdFilter = typeof req.query.bookId === "string" ? req.query.bookId.trim() : "";

    const owner = res.locals.owner;
    const [uploads, journalEntries, catalogEmbeddings] = await Promise.all([
      listUploads(owner),
      journalStore.list(owner),
      getCatalogEmbeddings(),
    ]);

    const documents: SearchDocument[] = bookIdFilter
      ? catalogDocs.filter((doc) => doc.bookId === bookIdFilter)
      : [...catalogDocs];

    const filteredUploads = uploads.filter((up) => !bookIdFilter || up.id === bookIdFilter);
    const uploadRecords = await Promise.all(
      filteredUploads.map((up) => getUpload(owner, up.id).catch(() => undefined))
    );

    for (let i = 0; i < filteredUploads.length; i += 1) {
      const up = filteredUploads[i];
      documents.push({
        id: `upload:${up.id}`,
        kind: "upload",
        bookId: up.id,
        title: up.title,
        subtitle: `${up.author} · Upload`,
        snippet: truncateSnippet(up.thesis || up.reference || ""),
        text: `${up.author} ${up.thesis} ${up.reference} ${(up.keyterms ?? []).join(" ")}`,
      });
      const pages = uploadRecords[i]?.pages ?? [];
      for (const page of pages.slice(0, 20)) {
        const text = page.text.trim();
        if (!text) continue;
        documents.push({
          id: `passage:${up.id}:${page.page}`,
          kind: "passage",
          bookId: up.id,
          title: up.title,
          subtitle: `${up.author} · Page ${page.page}`,
          snippet: truncateSnippet(text),
          page: page.page,
          text: text.slice(0, 4000),
        });
      }
    }

    for (const entry of journalEntries) {
      if (bookIdFilter && entry.bookId !== bookIdFilter) continue;
      const body = [entry.thesis, entry.recapNote ?? "", ...entry.messages.map((m) => m.content)]
        .join(" ")
        .trim();
      documents.push({
        id: `journal:${entry.id}`,
        kind: "journal",
        bookId: entry.bookId,
        title: entry.bookTitle,
        subtitle: `Journal note · ${entry.bookAuthor}`,
        snippet: truncateSnippet(entry.recapNote || entry.thesis || body),
        text: body,
      });
    }

    const hits = await retriever.search(q, documents, {
      limit,
      precomputedEmbeddings: catalogEmbeddings,
    });
    res.json({
      query: q,
      hits,
      provider: retriever.providerId,
      indexedCount: documents.length,
    });
  });

  return router;
}
