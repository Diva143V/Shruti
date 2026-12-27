import type { Book } from "@book-tale/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { BookCover } from "../../components/BookCover";
import { GraphBookStage } from "./GraphBookStage";
import { layoutOrbitBooks, orbitBookSize, orbitCenter, orbitWorldSize } from "./graphData";

export { layoutOrbitBooks };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function KnowledgeGraphView({
  books,
  username,
  onSelectBook,
  onDeleteBook,
}: {
  books: readonly Book[];
  username: string;
  onSelectBook: (book: Book) => void;
  onDeleteBook?: (book: Book) => Promise<void> | void;
}) {
  const stageRef = useRef<HTMLElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const bookNodes = useRef(new Map<string, HTMLButtonElement>());
  const lineNodes = useRef(new Map<string, SVGLineElement>());
  const pointer = useRef({ x: 0.5, y: 0.5 });
  const livePoints = useRef(new Map<string, { x: number; y: number }>());
  const activeIdRef = useRef<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [heldBook, setHeldBook] = useState<Book | null>(null);

  const world = useMemo(() => orbitWorldSize(size.width, size.height), [size.height, size.width]);
  const layout = useMemo(
    () => layoutOrbitBooks(books, world.width, world.height),
    [books, world.height, world.width]
  );
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const worldRefSize = useRef(world);
  worldRefSize.current = world;
  const viewRef = useRef(size);
  viewRef.current = size;
  activeIdRef.current = activeId;

  const activeBook = books.find((book) => book.id === activeId) ?? null;
  const bookSize = orbitBookSize(size.width || 1200);
  const readerName = username.trim() || "Reader";
  const readerInitial = (readerName[0] || "R").toUpperCase();
  const center = orbitCenter(world.width, world.height);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const update = () => {
      const rect = stage.getBoundingClientRect();
      setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let frame = 0;
    const started = performance.now();

    const tick = (now: number) => {
      const time = (now - started) / 1000;
      const current = layoutRef.current;
      const worldSize = worldRefSize.current;
      const view = viewRef.current;
      const { x: cx, y: cy } = orbitCenter(worldSize.width, worldSize.height);
      const px = (pointer.current.x - 0.5) * 6;
      const py = (pointer.current.y - 0.5) * 4;

      for (const item of current) {
        const node = bookNodes.current.get(item.id);
        const line = lineNodes.current.get(item.id);
        if (!node) continue;
        const hovered = activeIdRef.current === item.id;
        const held = hovered ? livePoints.current.get(item.id) : undefined;
        const driftX = Math.sin(time * 0.48 + item.phase) * item.drift;
        const driftY = Math.cos(time * 0.38 + item.phase * 1.2) * (item.drift * 0.78);
        const x = held ? held.x : item.x + driftX + px * item.depth;
        const y = held ? held.y : item.y + driftY + py * item.depth;
        livePoints.current.set(item.id, { x, y });
        const yaw = hovered ? -8 : item.tilt + Math.sin(time * 0.32 + item.phase) * 4;
        const pitch = hovered ? 4 : 7 + Math.cos(time * 0.28 + item.phase) * 2.5;
        const scale = item.scale * (hovered ? 1.22 : 1);
        node.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotateX(${pitch}deg) rotateY(${yaw}deg) scale(${scale})`;
        node.style.zIndex = hovered ? "8" : String(2 + Math.round(item.depth * 4));
        if (line) {
          const dx = x - cx;
          const dy = y - cy;
          const dist = Math.hypot(dx, dy) || 1;
          const inset = 42;
          line.setAttribute("x1", String(cx + (dx / dist) * inset));
          line.setAttribute("y1", String(cy + (dy / dist) * inset));
          line.setAttribute("x2", String(x - (dx / dist) * 22));
          line.setAttribute("y2", String(y - (dy / dist) * 22));
          line.style.opacity = hovered ? "0.95" : String(0.3 + item.depth * 0.28);
        }
        if (hovered && previewRef.current) {
          const preview = previewRef.current;
          const width = preview.offsetWidth || 280;
          const height = preview.offsetHeight || 168;
          const screenX = x;
          const screenY = y;
          const left = clamp(screenX + 28, 12, Math.max(12, view.width - width - 12));
          const preferTop = screenY - height - 18;
          const top = clamp(
            preferTop < 12 ? screenY + 36 : preferTop,
            view.width < 760 ? 168 : 12,
            Math.max(12, view.height - height - 12)
          );
          preview.style.transform = `translate3d(${left}px, ${top}px, 0)`;
          preview.classList.add("is-placed");
        }
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const held = books.find((book) => book.id === heldBook?.id) ?? null;

  return (
    <main className="orbit-graph-page">
      <header className="orbit-graph-copy">
        <p>Idea connections</p>
        <h1>Knowledge Graph</h1>
        <span>
          {books.length} books around @{readerName}. Hover a book for its preview. Choose one to hold it, then click it to open.
        </span>
      </header>

      <section
        ref={stageRef}
        className="orbit-graph"
        aria-label={`Books connected to ${readerName}`}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          pointer.current = {
            x: (event.clientX - rect.left) / Math.max(1, rect.width),
            y: (event.clientY - rect.top) / Math.max(1, rect.height),
          };
        }}
        onPointerLeave={() => {
          pointer.current = { x: 0.5, y: 0.5 };
        }}
      >
        <div
          ref={worldRef}
          className="orbit-world"
          style={{ width: world.width || "100%", height: world.height || "100%" }}
        >
          <div className="orbit-graph-glow" aria-hidden="true" />
          <svg className="orbit-graph-lines" width={world.width} height={world.height} aria-hidden="true">
            {layout.map((item) => (
              <line
                key={item.id}
                ref={(node) => {
                  if (node) lineNodes.current.set(item.id, node);
                  else lineNodes.current.delete(item.id);
                }}
                x1={center.x}
                y1={center.y}
                x2={item.x}
                y2={item.y}
              />
            ))}
          </svg>

          <div
            className="orbit-reader"
            aria-hidden="true"
            style={{ left: center.x || "50%", top: center.y || "50%" }}
          >
            <span className="orbit-bookplate">{readerInitial}</span>
            <strong>@{readerName}</strong>
          </div>

          {books.map((book) => (
            <button
              key={book.id}
              type="button"
              className={`orbit-book${activeId === book.id ? " is-active" : ""}`}
              style={{ width: bookSize, height: bookSize }}
              aria-label={`${book.title} by ${book.author}`}
              ref={(node) => {
                if (node) bookNodes.current.set(book.id, node);
                else bookNodes.current.delete(book.id);
              }}
              onPointerEnter={() => setActiveId(book.id)}
              onMouseEnter={() => setActiveId(book.id)}
              onPointerLeave={() => setActiveId((current) => (current === book.id ? null : current))}
              onFocus={() => setActiveId(book.id)}
              onBlur={() => setActiveId((current) => (current === book.id ? null : current))}
              onClick={() => {
                setActiveId(null);
                setHeldBook(book);
              }}
            >
              <span className="orbit-book-shadow" aria-hidden="true" />
              <span className="orbit-book-volume" aria-hidden="true">
                <span className="orbit-book-back" />
                <span className="orbit-book-spine" />
                <span className="orbit-book-pages" />
                <span className="orbit-book-top" />
                <span className="orbit-book-face">
                  <BookCover book={book} compact />
                  <span className="orbit-book-sheen" />
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {activeBook && !held && (
        <aside ref={previewRef} className="orbit-preview" aria-live="polite">
          <div className="orbit-preview-cover">
            <BookCover book={activeBook} compact />
          </div>
          <div>
            <p>{activeBook.genre}</p>
            <h2>{activeBook.title}</h2>
            <span>{activeBook.author}</span>
            <blockquote>{activeBook.thesis}</blockquote>
          </div>
        </aside>
      )}

      {held && (
        <GraphBookStage
          book={held}
          books={books}
          onStart={onSelectBook}
          onDismiss={() => setHeldBook(null)}
          onDelete={held.source === "upload" ? onDeleteBook : undefined}
        />
      )}
    </main>
  );
}

export default KnowledgeGraphView;
