import type { Book, JournalEntry } from "@book-tale/shared";
import { Background, Controls, MiniMap, ReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { GitBranch } from "lucide-react";
import { useMemo } from "react";
import { buildKnowledgeGraphData } from "./graphData";

export { buildKnowledgeGraphData };

export function KnowledgeGraphView({
  books,
  journalEntries,
  onSelectBook,
}: {
  books: readonly Book[];
  journalEntries: readonly JournalEntry[];
  onSelectBook: (book: Book) => void;
}) {
  const { nodes, edges } = useMemo(
    () => buildKnowledgeGraphData(books, journalEntries),
    [books, journalEntries]
  );

  return (
    <main className="v2-page v2-graph-page">
      <div className="v2-page-head">
        <div>
          <p className="v2-eyebrow">
            <GitBranch size={14} aria-hidden="true" /> Idea Connections
          </p>
          <h1>Knowledge Graph</h1>
          <p className="v2-subtitle">
            {nodes.length} nodes · {edges.length} thematic links &amp; debate threads. Click any
            book node to open it.
          </p>
        </div>
      </div>
      <section className="knowledge-graph-canvas" aria-label="Interactive book knowledge graph">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          fitView
          onNodeClick={(_event, node) => {
            const match = books.find((b) => b.id === node.id);
            if (match) onSelectBook(match);
          }}
        >
          <Background />
          <Controls />
          <MiniMap />
        </ReactFlow>
      </section>
    </main>
  );
}

export default KnowledgeGraphView;
