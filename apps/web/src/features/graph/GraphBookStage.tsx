import type { Book } from "@book-tale/shared";
import { ArrowRight, BookOpen, GitFork, LibraryBig } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { audioEngine } from "../../audio/audioEngine";
import { readSoundPrefs } from "../../audio/soundPrefs";
import { leafZ } from "../../components/bookScrollMath";
import { BookCover } from "../../components/BookCover";

const OPEN_MS = 1430;
const PAGE_TIMINGS = [
  { start: 260, length: 780, right: 22, left: 5 },
  { start: 440, length: 790, right: 19, left: 8 },
  { start: 625, length: 805, right: 16, left: 12 },
] as const;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(value: number) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

export function GraphBookStage({
  book,
  books,
  onStart,
  onDismiss,
  onDelete,
}: {
  book: Book;
  books: readonly Book[];
  onStart: (book: Book) => void;
  onDismiss: () => void;
  onDelete?: (book: Book) => Promise<void> | void;
}) {
  const stageRef = useRef<HTMLDialogElement>(null);
  const readRef = useRef<HTMLButtonElement>(null);
  const spreadRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLButtonElement>(null);
  const leaves = useRef<(HTMLSpanElement | null)[]>([]);
  const shadeRef = useRef<HTMLSpanElement>(null);
  const pose = useRef({ x: 0, y: 0, yaw: -16, pitch: 7 });
  const target = useRef({ x: 0, y: 0, yaw: -16, pitch: 7 });
  const openStarted = useRef<number | null>(null);
  const openedRef = useRef(false);
  const lastFrame = useRef(0);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const [opening, setOpening] = useState(false);
  const [opened, setOpened] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const connected = useMemo(
    () =>
      (book.connections ?? [])
        .map((conn) => {
          const related = books.find((item) => item.id === conn.bookId);
          return related ? { book: related, theme: conn.theme } : null;
        })
        .filter((item): item is { book: Book; theme: string } => item !== null),
    [book, books]
  );

  useEffect(() => {
    void book.id;
    let frame = 0;
    const started = performance.now();
    const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const tick = (now: number) => {
      const time = (now - started) / 1000;
      const elapsed = lastFrame.current ? Math.min(50, now - lastFrame.current) : 16;
      lastFrame.current = now;
      const follow = 1 - Math.exp(-elapsed / 82);
      const current = pose.current;
      const next = target.current;
      current.x += (next.x - current.x) * follow;
      current.y += (next.y - current.y) * follow;
      current.yaw += (next.yaw - current.yaw) * follow;
      current.pitch += (next.pitch - current.pitch) * follow;

      const openingElapsed = openStarted.current === null ? 0 :
        Math.max(0, now - openStarted.current);
      const turn = smoothstep(openingElapsed / 900);
      const angle = turn * -180;
      if (!openedRef.current) for (const [index, timing] of PAGE_TIMINGS.entries()) {
        const amount = smoothstep((openingElapsed - timing.start) / timing.length);
        const leafAngle = -180 * amount;
        const lift = Math.sin(Math.PI * amount);
        const leaf = leaves.current[index];
        if (!leaf) continue;
        leaf.style.transform = `translateZ(${leafZ(leafAngle, timing.right, timing.left)}px) rotateY(${leafAngle}deg)`;
        leaf.style.setProperty("--leaf-light", String(lift));
      }

      if (openingElapsed >= OPEN_MS && !openedRef.current) {
        openedRef.current = true;
        setOpened(true);
      }
      const curl = Math.sin(turn * Math.PI);
      const breathe = !canHover || turn > 0.02 ? 0 : Math.sin(time * 0.85) * 5;
      const tilt = current.pitch + turn * 3.5;
      const yaw = current.yaw * (1 - turn * 0.35);
      const roll = -3 + turn * 3;
      if (spreadRef.current) {
        spreadRef.current.style.setProperty("--open", String(turn));
        spreadRef.current.style.setProperty("--curl", String(curl));
        spreadRef.current.style.transform = `translate3d(${current.x}px, ${current.y + breathe}px, 0) rotateX(${tilt}deg) rotateY(${yaw}deg) rotateZ(${roll}deg)`;
      }
      if (coverRef.current) {
        coverRef.current.style.transform = `translateZ(${leafZ(angle, 24, 2)}px) rotateY(${angle}deg)`;
      }
      if (shadeRef.current) {
        shadeRef.current.style.opacity = String(curl);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [book.id]);

  useEffect(() => {
    const dialog = stageRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (opened) readRef.current?.focus({ preventScroll: true });
  }, [opened]);

  function beginOpen() {
    if (opening) return;
    drag.current = null;
    target.current = { x: 0, y: 0, yaw: -8, pitch: 8 };
    openStarted.current = performance.now();
    audioEngine.setPrefs(readSoundPrefs());
    audioEngine.playSfx("page-flip");
    setOpening(true);
  }

  async function handleDelete() {
    if (!onDelete || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete(book);
      onDismiss();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete this book.");
      setDeleting(false);
    }
  }

  return (
    <dialog
      ref={stageRef}
      aria-label={book.title}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      className={`graph-book-stage${opening ? " is-opening" : ""}${opened ? " is-open" : ""}`}
      onPointerMove={(event) => {
        if (opened) {
          if (event.pointerType !== "mouse" || !spreadRef.current) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = clamp((event.clientX - rect.left) / rect.width, 0, 1);
          const y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
          const overControl = event.target instanceof Element && !!event.target.closest("button, a, .graph-spread-right");
          target.current.yaw = overControl ? -8 : -8 + (x - 0.5) * 9;
          target.current.pitch = overControl ? 8 : 8 - (y - 0.5) * 6;
          spreadRef.current.style.setProperty("--light-x", `${x * 100}%`);
          spreadRef.current.style.setProperty("--light-y", `${y * 100}%`);
          return;
        }
        if (opening) return;
        const stage = stageRef.current;
        if (!stage) return;
        const rect = stage.getBoundingClientRect();
        const nx = (event.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
        const ny = (event.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
        if (!drag.current && event.pointerType === "mouse") {
          target.current.yaw = -16 + nx * 14;
          target.current.pitch = 7 - ny * 8;
        }
        const active = drag.current;
        if (!active || active.pointerId !== event.pointerId) return;
        const dx = event.clientX - active.startX;
        const dy = event.clientY - active.startY;
        if (!active.moved && Math.hypot(dx, dy) < 6) return;
        active.moved = true;
        const limitX = stage.clientWidth * 0.22;
        const limitY = stage.clientHeight * 0.18;
        target.current.x = clamp(active.originX + dx, -limitX, limitX);
        target.current.y = clamp(active.originY + dy, -limitY, limitY);
        target.current.yaw = clamp(-16 + dx * 0.06, -36, 22);
        target.current.pitch = clamp(7 - dy * 0.04, -6, 16);
      }}
      onPointerLeave={() => {
        if (!opened) return;
        target.current.yaw = -8;
        target.current.pitch = 8;
        spreadRef.current?.style.removeProperty("--light-x");
        spreadRef.current?.style.removeProperty("--light-y");
      }}
      onPointerUp={(event) => {
        if (drag.current?.pointerId === event.pointerId) {
          suppressClick.current = drag.current.moved;
          drag.current = null;
        }
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <button type="button" className="graph-book-dismiss" onClick={onDismiss}>
        Back to the graph
      </button>

      <div className="graph-spread-scene">
        <span className="graph-book-shadow" aria-hidden="true" />
        <div
          ref={spreadRef}
          className="graph-spread"
          style={{ transform: "translate3d(0, 0, 0) rotateX(7deg) rotateY(-16deg)" }}
          onPointerDown={(event) => {
            if (event.button !== 0 || opening) return;
            if (!(event.target instanceof Element) || !event.target.closest(".graph-spread-cover")) {
              suppressClick.current = false;
            }
            drag.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              originX: target.current.x,
              originY: target.current.y,
              moved: false,
            };
          }}
        >
          <div className="graph-spread-board" aria-hidden="true" />
          <span className="graph-page-block graph-page-block-left" aria-hidden="true" />
          <span className="graph-page-block graph-page-block-right" aria-hidden="true" />
          <span className="graph-binding-ribbon" aria-hidden="true" />
          <div className="graph-spread-right" inert={!opened}>
            <div className="graph-thesis-heading">
              <p className="graph-spread-kicker">Core thesis to debate</p>
              <p className="graph-spread-thesis">{book.thesis}</p>
            </div>
            <p className="graph-spread-note">{book.reference}</p>
            {connected.length > 0 && (
              <div className="graph-spread-links">
                <span>
                  <GitFork size={12} aria-hidden="true" /> Connected ideas
                </span>
                {connected.map(({ book: related, theme }) => (
                  <button
                    type="button"
                    key={related.id}
                    onClick={() => onStart(related)}
                  >
                    <strong>{related.title}</strong>
                    <small>{theme}</small>
                  </button>
                ))}
              </div>
            )}
            <div className="graph-spread-actions">
              <button type="button" className="primary" ref={readRef} onClick={() => onStart(book)}>
                Read or listen <ArrowRight size={16} aria-hidden="true" />
              </button>
              <a className="outline" href={`#/read/${encodeURIComponent(book.id)}`} onClick={onDismiss}>
                <BookOpen size={15} aria-hidden="true" /> Read &amp; narrate
              </a>
              <button type="button" className="ghost" onClick={onDismiss}>
                Keep browsing
              </button>
              {book.source === "upload" && onDelete && (
                <button type="button" className="ghost" disabled={deleting} onClick={() => void handleDelete()}>
                  {deleting ? "Deleting…" : "Delete book"}
                </button>
              )}
            </div>
            {deleteError && (
              <p className="graph-spread-error" role="alert">
                {deleteError}
              </p>
            )}
          </div>
          <span className="graph-spread-foredge" aria-hidden="true" />
          <span className="graph-spread-spine" aria-hidden="true" />
          {PAGE_TIMINGS.map((page, index) => (
            <span
              aria-hidden="true"
              className={`graph-paper-leaf${index === 2 ? " graph-paper-title-leaf" : ""}`}
              key={page.start}
              ref={(node) => { leaves.current[index] = node; }}
              style={{ transform: `translateZ(${page.right}px)` }}
            >
              <span className="graph-paper-face graph-paper-recto">
                <small>{index === 0 ? "Shruti" : index === 1 ? book.genre : "Core thesis"}</small>
                <span className="graph-paper-rule" />
              </span>
              <span className="graph-paper-face graph-paper-verso">
                {index === 2 ? <>
                  <span className="graph-ex-libris"><LibraryBig size={13} /> Shruti Library</span>
                  <span className="graph-frontispiece"><BookCover book={book} compact /></span>
                  <small>{book.genre}</small>
                  <strong>{book.title}</strong>
                  <span className="graph-book-byline">{book.author}</span>
                </> : <small>{book.author}</small>}
              </span>
            </span>
          ))}
          <button
            ref={coverRef}
            type="button"
            className="graph-spread-cover"
            aria-label={`Open ${book.title} by ${book.author}`}
            aria-disabled={opening}
            tabIndex={opening ? -1 : 0}
            onClick={() => {
              if (suppressClick.current) {
                suppressClick.current = false;
                return;
              }
              beginOpen();
            }}
          >
            <span className="graph-spread-face graph-spread-front">
              <BookCover book={book} />
              <span className="graph-book-sheen" aria-hidden="true" />
            </span>
            <span className="graph-spread-face graph-spread-inside" aria-hidden="true">
              <small>Shruti</small>
            </span>
            <span ref={shadeRef} className="graph-spread-curl" aria-hidden="true" />
          </button>
        </div>
      </div>

      <p className="graph-book-hint">
        <strong>{book.title}</strong>
        {opened ? "The book is open." : opening ? "Opening the book." : "Drag the book to move it. Click it to open."}
      </p>
    </dialog>
  );
}
