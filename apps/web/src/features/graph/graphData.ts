import type { Book, JournalEntry } from "@book-tale/shared";
import type { Edge, Node } from "@xyflow/react";

export function buildKnowledgeGraphData(
  books: readonly Book[],
  journalEntries: readonly JournalEntry[]
): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const sampleBooks = books.slice(0, 18);
  const byId = new Set(sampleBooks.map((b) => b.id));
  const radius = 290;

  sampleBooks.forEach((book, idx) => {
    const angle = (idx / Math.max(1, sampleBooks.length)) * Math.PI * 2;
    const x = Math.round(420 + Math.cos(angle) * radius);
    const y = Math.round(320 + Math.sin(angle) * radius);
    nodes.push({
      id: book.id,
      position: { x, y },
      data: { label: `${book.title}\n(${book.author})` },
      style: {
        padding: "10px 14px",
        borderRadius: "10px",
        border: "1px solid var(--line-strong, #c5b49b)",
        background: "var(--surface, #fffbf4)",
        color: "var(--ink, #231912)",
        fontSize: "12px",
        width: 175,
        textAlign: "center",
      },
    });
  });

  const seenEdges = new Set<string>();
  for (const book of sampleBooks) {
    for (const conn of book.connections ?? []) {
      if (!byId.has(conn.bookId)) continue;
      const pair = [book.id, conn.bookId].sort().join("--");
      if (seenEdges.has(pair)) continue;
      seenEdges.add(pair);
      edges.push({
        id: `edge-${pair}`,
        source: book.id,
        target: conn.bookId,
        label: conn.theme,
        animated: false,
      });
    }
  }

  journalEntries.slice(0, 8).forEach((entry, idx) => {
    const nodeId = `journal-${entry.id}`;
    nodes.push({
      id: nodeId,
      position: { x: 100 + idx * 190, y: 700 },
      data: { label: `Journal: ${entry.bookTitle}` },
      style: {
        padding: "8px 12px",
        borderRadius: "999px",
        border: "1px dashed var(--accent, #8b4513)",
        background: "var(--surface-soft, #f5ede0)",
        color: "var(--ink, #231912)",
        fontSize: "11px",
      },
    });
    if (byId.has(entry.bookId)) {
      edges.push({
        id: `edge-j-${entry.id}`,
        source: entry.bookId,
        target: nodeId,
        animated: true,
      });
    }
  });

  return { nodes, edges };
}
