import type { Book } from "@book-tale/shared";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BookOpen, GitFork, Search, Sparkles, X } from "lucide-react";
import { BookCover } from "../../components/BookCover";
import { GraphBookStage } from "./GraphBookStage";
import { assignOrbits, createOrbitTracks, layoutOrbitBooks, orbitBookSize, orbitCenter, orbitWorldSize, sampleOrbit, sampleReaderPage, sampleReaderSpark, READER_PAGE_CYCLE, READER_SPARK_DELAYS, READER_SPARK_DURATION } from "./graphData";

export { layoutOrbitBooks };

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
  const relationNodes = useRef(new Map<string, SVGPathElement>());
  const bookNodes = useRef(new Map<string, HTMLButtonElement>());
  const spokesRef = useRef<SVGPathElement>(null);
  const selectedSpokeRef = useRef<SVGPathElement>(null);
  const cometRef = useRef<SVGGElement>(null);
  const readerPageRef = useRef<HTMLSpanElement>(null);
  const sparkNodes = useRef<(SVGGElement | null)[]>([]);
  const livePoints = useRef(new Map<string, { x: number; y: number }>());
  const poses = useRef(new Map<string, { yaw: number; pitch: number; scale: number }>());
  const activeIdRef = useRef<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<"all" | "catalog" | "upload">("all");
  const [heldBook, setHeldBook] = useState<Book | null>(null);
  const held = books.find((book) => book.id === heldBook?.id) ?? null;

  const visibleBooks = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return books.filter((book) => {
      if (source === "upload" && book.source !== "upload") return false;
      if (source === "catalog" && book.source === "upload") return false;
      return [book.title, book.author, book.genre].some((value) => value.toLocaleLowerCase().includes(search));
    });
  }, [books, query, source]);
  const visibleIds = useMemo(() => new Set(visibleBooks.map((book) => book.id)), [visibleBooks]);
  const activeBook = visibleBooks.find((book) => book.id === activeId) ?? null;
  const connections = useMemo(() => {
    if (!activeBook) return [];
    const links = new Map<string, string>();
    for (const link of activeBook.connections ?? []) {
      if (visibleIds.has(link.bookId) && link.bookId !== activeBook.id) links.set(link.bookId, link.theme);
    }
    for (const candidate of visibleBooks) {
      if (candidate.id === activeBook.id || links.has(candidate.id)) continue;
      const inbound = candidate.connections?.find((link) => link.bookId === activeBook.id);
      if (inbound) links.set(candidate.id, inbound.theme);
    }
    return [...links].map(([id, theme]) => ({ id, theme }));
  }, [activeBook, visibleBooks, visibleIds]);
  const relatedIds = new Set(connections.map((link) => link.id));
  const world = useMemo(() => orbitWorldSize(size.width, size.height), [size.height, size.width]);
  const layout = useMemo(
    () => layoutOrbitBooks(visibleBooks, world.width, world.height),
    [visibleBooks, world.height, world.width]
  );
  const tracks = useMemo(() => createOrbitTracks(world.width, world.height), [world]);
  const slots = useMemo(() => assignOrbits(layout.length, tracks), [layout.length, tracks]);
  const live = useRef({ layout, world, slots, tracks, inspecting: !!held });
  live.current = { layout, world, slots, tracks, inspecting: !!held };
  activeIdRef.current = activeId;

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
    let previous = performance.now();
    let elapsed = 0;
    let speed = 0;
    let readerTime = 0;
    const destinations: { cycle: number; id: string }[] = [];

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(now - previous, 40);
      previous = now;
      const { layout: current, world: worldSize, slots: orbitSlots, tracks: orbitTracks, inspecting } = live.current;
      const { x: cx, y: cy } = orbitCenter(worldSize.width, worldSize.height);
      const follow = 1 - Math.exp(-dt / 110);
      const desiredSpeed = inspecting ? 0.44 : activeIdRef.current ? 0.58 : 1;
      speed += (desiredSpeed - speed) * (1 - Math.exp(-dt / 420));
      elapsed += dt * speed / 1000;
      readerTime += dt / 1000;

      let spokes = "";
      let selectedSpoke = "";
      for (const [index, item] of current.entries()) {
        const node = bookNodes.current.get(item.id);
        if (!node) continue;
        const hovered = activeIdRef.current === item.id;
        const slot = orbitSlots[index];
        const orbit = slot ? sampleOrbit(slot.track, slot.phase + elapsed / slot.track.period) : null;
        const x = orbit ? cx + orbit.x : item.x;
        const y = orbit ? cy + orbit.y : item.y;
        livePoints.current.set(item.id, { x, y });
        const yaw = hovered ? -5 : orbit ? -14 + orbit.x / 100 : item.tilt;
        const pitch = hovered ? 3 : 7 + (orbit?.depth ?? 0) * 4;
        const scale = (orbit ? 0.85 + orbit.depth * 0.1 : item.scale) * (hovered ? 1.18 : 1);
        const pose = poses.current.get(item.id) ?? { yaw, pitch, scale };
        pose.yaw += (yaw - pose.yaw) * follow;
        pose.pitch += (pitch - pose.pitch) * follow;
        pose.scale += (scale - pose.scale) * follow;
        poses.current.set(item.id, pose);
        node.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotateX(${pose.pitch}deg) rotateY(${pose.yaw}deg) scale(${pose.scale})`;
        node.style.zIndex = hovered ? "11" : String(3 + Math.round(((orbit?.depth ?? 0) + 1) * 3));
        const dx = x - cx;
        const dy = y - cy;
        const distance = Math.hypot(dx, dy) || 1;
        const inset = 44;
        const spoke = `M${(cx + dx / distance * inset).toFixed(1)},${(cy + dy / distance * inset).toFixed(1)}L${(x - dx / distance * 22).toFixed(1)},${(y - dy / distance * 22).toFixed(1)}`;
        if (hovered) selectedSpoke = spoke;
        else spokes += spoke;
      }
      spokesRef.current?.setAttribute("d", spokes);
      selectedSpokeRef.current?.setAttribute("d", selectedSpoke);

      const page = sampleReaderPage(readerTime);
      if (readerPageRef.current) {
        const style = readerPageRef.current.style;
        style.transform = `rotateY(${page.angle.toFixed(2)}deg)`;
        style.opacity = page.visibility.toFixed(2);
        style.setProperty("--page-light", page.shine.toFixed(2));
      }

      for (const [index, delay] of READER_SPARK_DELAYS.entries()) {
        const star = sparkNodes.current[index];
        if (!star) continue;
        const cycle = Math.floor(readerTime / READER_PAGE_CYCLE);
        const age = readerTime % READER_PAGE_CYCLE - delay;
        if (age < 0 || age >= READER_SPARK_DURATION || !current.length) {
          star.setAttribute("opacity", "0");
          continue;
        }
        if (destinations[index]?.cycle !== cycle) {
          // Send each turn's sparks to a spread of covers before moving to the next group.
          const spacing = Math.max(1, Math.floor(current.length / READER_SPARK_DELAYS.length));
          const slot = (cycle + index * spacing) % current.length;
          destinations[index] = { cycle, id: current[slot].id };
        }
        const targetId = destinations[index].id;
        const target = bookNodes.current.has(targetId) ? livePoints.current.get(targetId) : undefined;
        if (!target) {
          star.setAttribute("opacity", "0");
          continue;
        }
        const dx = target.x - cx;
        const dy = target.y - cy;
        const distance = Math.hypot(dx, dy) || 1;
        const inset = Math.min(32, distance * 0.22);
        const end = { x: target.x - dx / distance * inset, y: target.y - dy / distance * inset };
        const spark = sampleReaderSpark(
          { x: cx, y: cy - 6 },
          end,
          age / READER_SPARK_DURATION,
          index % 2 ? -0.16 : 0.16,
        );
        const heading = Math.atan2(dy, dx) * 180 / Math.PI;
        star.setAttribute("transform", `translate(${spark.x.toFixed(1)} ${spark.y.toFixed(1)}) rotate(${heading.toFixed(1)}) scale(${spark.scale.toFixed(2)})`);
        star.setAttribute("opacity", spark.opacity.toFixed(2));
      }

      const outer = orbitTracks.at(-1);
      if (outer && cometRef.current) {
        for (const [index, dot] of Array.from(cometRef.current.children).entries()) {
          const point = sampleOrbit(outer, 0.16 + elapsed / 18 - index * 0.003);
          dot.setAttribute("cx", String(cx + point.x));
          dot.setAttribute("cy", String(cy + point.y));
        }
      }

      const from = activeIdRef.current ? livePoints.current.get(activeIdRef.current) : undefined;
      if (from) {
        for (const [id, path] of relationNodes.current) {
          const to = livePoints.current.get(id);
          if (!to) continue;
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          path.setAttribute("d", `M ${from.x} ${from.y} Q ${from.x + dx / 2 - dy * 0.16} ${from.y + dy / 2 + dx * 0.16} ${to.x} ${to.y}`);
        }
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <main className="orbit-graph-page">
      <header className="orbit-graph-copy" inert={!!held}>
        <div>
          <p><Sparkles size={13} aria-hidden="true" /> From the library</p>
          <h1>Knowledge Graph</h1>
          <span>Follow the ideas that connect your books.</span>
        </div>
        <div className="orbit-tools">
          <label className="orbit-search">
            <Search size={16} aria-hidden="true" />
            <input aria-label="Find a book" placeholder="Find a book or author" value={query} onChange={(event) => {
              setActiveId(null);
              setQuery(event.target.value);
            }} />
            {query && <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><X size={15} /></button>}
          </label>
          <div className="orbit-filters">
            {([["all", "All books"], ["catalog", "Catalog"], ["upload", "Uploads"]] as const).map(([value, label]) => (
              <button type="button" key={value} aria-pressed={source === value} onClick={() => {
                setActiveId(null);
                setSource(value);
              }}>{label}</button>
            ))}
          </div>
        </div>
      </header>

      <section
        ref={stageRef}
        className={`orbit-graph${activeBook ? " has-focus" : ""}`}
        inert={!!held}
        aria-label={`Books connected to ${readerName}`}
      >
        <div
          className="orbit-world"
          style={{ width: world.width || "100%", height: world.height || "100%" }}
        >
          <div className="orbit-graph-glow" aria-hidden="true" />
          <svg className="orbit-graph-lines" width={world.width} height={world.height} aria-hidden="true">
            {tracks.map((track, index) => (
              <g key={track.period}>
                <ellipse className="orbit-track-marks" cx={center.x} cy={center.y} rx={track.rx} ry={track.ry} />
                <ellipse className="orbit-track" cx={center.x} cy={center.y} rx={track.rx} ry={track.ry} />
                {index === tracks.length - 1 && <g className="orbit-comet" ref={cometRef}>
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((dot) => <circle key={`comet-${dot}`} r={Math.max(0.9, 3.5 - dot * 0.28)} opacity={1 - dot / 10} />)}
                </g>}
              </g>
            ))}
            <path ref={spokesRef} className="orbit-spokes" />
            <path ref={selectedSpokeRef} className="orbit-selected-spoke" />
            <g className="orbit-reader-sparks">
              {READER_SPARK_DELAYS.map((delay, index) => (
                <g key={delay} opacity={0} ref={(node) => { sparkNodes.current[index] = node; }}>
                  <circle cx="-15" r="1" opacity=".34" />
                  <circle cx="-8" cy="1" r="1.5" opacity=".65" />
                  <path d="M0 -6 1.55 -1.6 6 0 1.55 1.6 0 6 -1.55 1.6 -6 0 -1.55 -1.6Z" />
                </g>
              ))}
            </g>
            {connections.map(({ id }) => (
              <path key={id} className="orbit-relation" pathLength={1} ref={(node) => {
                if (node) relationNodes.current.set(id, node);
                else relationNodes.current.delete(id);
              }} />
            ))}
          </svg>

          <div
            className="orbit-reader"
            aria-hidden="true"
            style={{ left: center.x || "50%", top: center.y || "50%" }}
          >
            <span className="orbit-reader-book">
              <span className="orbit-reader-cover" />
              <span className="orbit-reader-paper orbit-reader-paper-left"><b>{readerInitial}</b></span>
              <span className="orbit-reader-paper orbit-reader-paper-right">
                <i />
              </span>
              <span className="orbit-reader-binding" />
              <span className="orbit-reader-ribbon" />
              <span className="orbit-reader-leaf" ref={readerPageRef}>
                <span className="orbit-reader-leaf-front" />
                <span className="orbit-reader-leaf-back"><b>{readerInitial}</b></span>
              </span>
            </span>
            <strong>@{readerName}</strong>
          </div>

          {visibleBooks.length === 0 && <div className="orbit-empty" role="status">
            <BookOpen size={25} aria-hidden="true" />
            <strong>{query ? "No matching books" : source === "upload" ? "No uploaded books yet" : "No books to explore"}</strong>
            {query ? <button type="button" onClick={() => setQuery("")}>Clear search</button> :
              source === "upload" && <a href="#/library">Go to the library</a>}
          </div>}
          {visibleBooks.map((book, index) => (
            <button
              key={book.id}
              type="button"
              className={`orbit-book${activeId === book.id ? " is-active" : relatedIds.has(book.id) ? " is-related" : ""}`}
              style={{ width: bookSize, height: bookSize, "--arrival": `${Math.min(index, 24) * 15}ms` } as CSSProperties}
              aria-label={`${book.title} by ${book.author}`}
              ref={(node) => {
                if (node) bookNodes.current.set(book.id, node);
                else bookNodes.current.delete(book.id);
              }}
              onPointerEnter={(event) => { if (event.pointerType === "mouse") setActiveId(book.id); }}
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

      <footer className="orbit-legend" aria-hidden="true">
        <span><i /> Your library</span><span><i /> Shared idea</span>
      </footer>
      <p className="orbit-count" role="status">{visibleBooks.length} {visibleBooks.length === 1 ? "book" : "books"}</p>
      {activeBook && !held && (
        <aside key={activeBook.id} className="orbit-preview is-placed">
          <div className="orbit-preview-cover">
            <BookCover book={activeBook} compact />
          </div>
          <div>
            <p>{activeBook.genre}</p>
            <h2>{activeBook.title}</h2>
            <span>{activeBook.author}</span>
            <blockquote>{activeBook.thesis}</blockquote>
            {connections.length > 0 && <span className="orbit-preview-theme">
              <GitFork size={14} aria-hidden="true" /> {connections[0].theme}
              {connections.length > 1 && <small>+{connections.length - 1}</small>}
            </span>}
          </div>
        </aside>
      )}

      {held && (
        <GraphBookStage
          key={held.id}
          book={held}
          books={books}
          onStart={onSelectBook}
          onDismiss={() => {
            setHeldBook(null);
            requestAnimationFrame(() => bookNodes.current.get(held.id)?.focus({ preventScroll: true }));
          }}
          onDelete={held.source === "upload" ? onDeleteBook : undefined}
        />
      )}
    </main>
  );
}

export default KnowledgeGraphView;
