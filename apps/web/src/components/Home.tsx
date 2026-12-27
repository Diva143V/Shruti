import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowDown,
  ArrowRight,
  AudioLines,
  BookOpen,
  Bookmark,
  Check,
  Headphones,
  KeyRound,
  LogIn,
  Menu,
  Mic,
  Play,
  Search,
  Square,
  UserPlus,
  X,
} from "lucide-react";
import type { AuthSessionResponse, AuthUser, Book, SarvamKeyStatus } from "@book-tale/shared";
import { useBookScroll } from "./useBookScroll";
import "./Home.css";

const library = "/app/#/library";
const KEY_REMINDER_DISMISS_KEY = "shruti.sarvam-key-reminder-dismissed";

type CatalogTab = "all" | "modern" | "classics" | "sacred";

function matchesCatalogTab(book: Book, tab: CatalogTab): boolean {
  if (tab === "all") return true;
  if (tab === "sacred") return book.collection === "sacred";
  if (tab === "classics") {
    return book.collection === "classics" || (book.collection === undefined && book.coverIndex !== undefined);
  }
  return book.collection === "modern" || (book.collection === undefined && book.coverIndex === undefined);
}

function LandingBookArtwork({ book }: { book: Book }) {
  if (book.coverIndex !== undefined) {
    return (
      <div
        className="landing-book-sprite"
        role="img"
        aria-label={`${book.title} by ${book.author} cover`}
        style={{
          backgroundImage: "url(/book-covers.png)",
          backgroundSize: "600% 200%",
          backgroundPosition: `${(book.coverIndex % 6) * 20}% ${Math.floor(book.coverIndex / 6) * 100}%`,
        }}
      />
    );
  }
  if (book.coverUrl) {
    return (
      <img
        src={book.coverUrl}
        alt={book.title}
        loading="lazy"
        className={book.collection === "sacred" ? "sacred-fit" : ""}
      />
    );
  }
  return (
    <div className="landing-book-card-fallback">
      <BookOpen size={24} strokeWidth={1.4} aria-hidden="true" />
      <span>{book.title}</span>
    </div>
  );
}

const chapters = [
  { label: "Cover", destination: "#cover" },
  { label: "The question", destination: "#open-book" },
  { label: "Voices & sound", destination: "#voices" },
  { label: "How it works", destination: "#how-it-works" },
  { label: "Your turn", destination: "#your-turn" },
];

const exchanges = [
  {
    bookId: "bhagavad-gita",
    bookTitle: "Bhagavad Gītā",
    perspective: "Krishna’s perspective",
    label: "Duty and doubt",
    question: "If doing my duty hurts someone I love, why should I do it?",
    answer: "Start by asking what makes it your duty. If you act from fear of disappointing others, that is a different thing from acting because you believe it is right. But if you walk away, who bears the cost of your refusal?",
  },
  {
    bookId: "bhagavad-gita",
    bookTitle: "Bhagavad Gītā",
    perspective: "Krishna’s perspective",
    label: "Action and results",
    question: "If I let go of the outcome, what keeps me from doing careless work?",
    answer: "Care for the work is different from needing it to end in your favor. You can prepare carefully, choose the best action you see, and still admit that the result depends on more than you. Which part of the work is yours to do?",
  },
  {
    bookId: "frankenstein",
    bookTitle: "Frankenstein",
    perspective: "A reply inspired by Mary Shelley",
    label: "The cost of invention",
    question: "How long does an inventor owe anything to what they create?",
    answer: "If you bring something into the world knowing it will depend on you, its first failure is a reason to stay and help. You may eventually be able to hand that care over. Who would accept it, and what would they need from you?",
  },
  {
    bookId: "pride-and-prejudice",
    bookTitle: "Pride and Prejudice",
    perspective: "A reply inspired by Jane Austen",
    label: "First impressions",
    question: "When is it sensible to trust a first impression?",
    answer: "You can trust it enough to pay attention. The trouble begins when a charming acquaintance tells you exactly what you hoped to hear, and you stop asking whether they witnessed it. What would you need to learn to change your mind?",
  },
];

const shelf = [
  { cover: "mahabharata.webp", title: "Mahābhārata" },
  { cover: "upanishads.webp", title: "The Principal Upaniṣads" },
  { cover: "bhagavad-gita.webp", title: "Bhagavad Gītā" },
  { cover: "project-hail-mary.jpg", title: "Project Hail Mary" },
  { cover: "normal-people.jpg", title: "Normal People" },
];

const leaves = [
  { x: 12, y: 61, angle: -48, speed: 1.4, size: 56 },
  { x: 22, y: 20, angle: 28, speed: .8, size: 39 },
  { x: 33, y: 77, angle: -23, speed: 1.05, size: 64 },
  { x: 52, y: 19, angle: -33, speed: 1.65, size: 49 },
  { x: 67, y: 71, angle: 38, speed: .9, size: 58 },
  { x: 77, y: 26, angle: 21, speed: 1.6, size: 46 },
  { x: 85, y: 55, angle: -26, speed: 1.25, size: 67 },
  { x: 93, y: 33, angle: 67, speed: 1.1, size: 31 },
];

const motes = [
  { x: 18, y: 31, size: 4, delay: 0, dur: 6.4 },
  { x: 27, y: 58, size: 6, delay: -2.1, dur: 7.8 },
  { x: 35, y: 24, size: 3, delay: -4.2, dur: 5.9 },
  { x: 44, y: 69, size: 5, delay: -1.4, dur: 8.2 },
  { x: 51, y: 18, size: 4, delay: -3.5, dur: 6.8 },
  { x: 58, y: 74, size: 3, delay: -0.9, dur: 5.6 },
  { x: 64, y: 28, size: 6, delay: -5.1, dur: 7.5 },
  { x: 72, y: 62, size: 4, delay: -2.8, dur: 6.2 },
  { x: 79, y: 36, size: 5, delay: -1.1, dur: 8.5 },
  { x: 84, y: 71, size: 3, delay: -3.9, dur: 6.1 },
  { x: 23, y: 76, size: 4, delay: -4.7, dur: 7.1 },
  { x: 69, y: 16, size: 3, delay: -0.4, dur: 5.7 },
];

const voiceBars = [0.38, 0.72, 1, 0.56, 0.88, 0.44, 0.94, 0.62, 0.34];

function BookArt() {
  return (
    <div className="landing-book-float">
      <div className="landing-book">
        <div className="landing-cover-base-left" />
        <div className="landing-cover-base" />
        <div className="landing-page-block-left" />
        <div className="landing-page-block" />
        <div className="landing-book-spine" />
        <span className="landing-book-ribbon" />
        <div className="landing-paper landing-book-end">
          <span className="landing-print-rule" />
          <p>What would<br /><em>you ask?</em></p>
          <span className="landing-print-rule" />
        </div>
        <div className="landing-leaf landing-leaf-last">
          <div className="landing-paper landing-face landing-face-front landing-fan-sheet" aria-hidden="true" />
          <div className="landing-paper landing-face landing-face-back landing-print-guide">
            <span className="landing-print-rule" />
            <div className="landing-guide-step landing-guide-step-1"><BookOpen /><span>Read</span></div>
            <div className="landing-guide-step landing-guide-step-2"><Headphones /><span>Listen</span></div>
            <div className="landing-guide-step landing-guide-step-3"><Mic /><span>Debate</span></div>
            <span className="landing-print-rule" />
          </div>
        </div>
        <div className="landing-leaf landing-leaf-fan landing-leaf-fan-3" aria-hidden="true">
          <div className="landing-paper landing-face landing-face-front landing-fan-sheet" />
          <div className="landing-paper landing-face landing-face-back landing-fan-sheet" />
        </div>
        <div className="landing-leaf landing-leaf-fan landing-leaf-fan-2" aria-hidden="true">
          <div className="landing-paper landing-face landing-face-front landing-fan-sheet" />
          <div className="landing-paper landing-face landing-face-back landing-fan-sheet" />
        </div>
        <div className="landing-leaf landing-leaf-fan landing-leaf-fan-1" aria-hidden="true">
          <div className="landing-paper landing-face landing-face-front landing-fan-sheet" />
          <div className="landing-paper landing-face landing-face-back landing-fan-sheet" />
        </div>
        <div className="landing-leaf landing-leaf-voice">
          <div className="landing-paper landing-face landing-face-front landing-book-voice">
            <small>Immersive audio</small>
            <AudioLines size={28} strokeWidth={1.35} />
            <div className="landing-ink-waves" aria-hidden="true">
              {voiceBars.map((level, index) => (
                <i
                  key={index}
                  style={{
                    "--bar-level": level,
                    "--bar-delay": `${index * -0.18}s`,
                  } as CSSProperties}
                />
              ))}
            </div>
            <p>Every book carries<br />its own voice.</p>
          </div>
          <div className="landing-paper landing-face landing-face-back landing-fan-sheet" aria-hidden="true" />
        </div>
        <div className="landing-leaf landing-leaf-gita">
          <div className="landing-paper landing-face landing-face-front landing-book-illustration">
            <img src="/landing-gita.webp" alt="" width="720" height="960" />
          </div>
          <div className="landing-paper landing-face landing-face-back landing-book-title">
            <small>Socratic reply</small>
            <span className="landing-print-rule" />
            <p>“Hear the silence before the argument begins.”</p>
            <span className="landing-print-rule" />
          </div>
        </div>
        <div className="landing-leaf landing-leaf-intro">
          <div className="landing-paper landing-face landing-face-front landing-flyleaf">
            <BookOpen size={39} strokeWidth={1.15} />
            <span>Shruti</span>
          </div>
          <div className="landing-paper landing-face landing-face-back landing-book-title landing-book-quote">
            <small>The reader asks</small>
            <span className="landing-print-rule" />
            <p><span className="landing-quote-ink">“{exchanges[0].question}”</span></p>
            <span className="landing-print-rule" />
          </div>
        </div>
        <div className="landing-leaf landing-leaf-cover">
          <div className="landing-face landing-face-front landing-book-cover">
            <span className="landing-cover-sheen" aria-hidden="true" />
            <div className="landing-cover-border">
              <strong>Shruti</strong>
            </div>
          </div>
          <div className="landing-face landing-face-back landing-cover-inside" />
        </div>
      </div>
    </div>
  );
}

function LibraryLink({ children, className = "" }: { children: string; className?: string }) {
  return <a className={`landing-cta ${className}`} href={library}>{children}<ArrowRight size={17} aria-hidden="true" /></a>;
}

function DebatePreview({ catalog, onExplore }: { catalog: Book[]; onExplore: (book: Book) => void }) {
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const exchange = exchanges[selected];
  const book = catalog.find(item => item.id === exchange.bookId);

  function stopPlayback() {
    if (!speech.current) return;
    speech.current = null;
    window.speechSynthesis.cancel();
  }

  useEffect(() => () => {
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
  }, []);

  function selectPrompt(index: number) {
    if (index === selected) return;
    stopPlayback();
    setPlaying(false);
    setAudioError(false);
    setSelected(index);
  }

  function playReply() {
    if (speech.current) {
      stopPlayback();
      setPlaying(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(exchange.answer);
    utterance.lang = "en";
    utterance.rate = .89;
    function finish(failed: boolean) {
      if (speech.current !== utterance) return;
      speech.current = null;
      setPlaying(false);
      setAudioError(failed);
    }
    utterance.onend = () => finish(false);
    utterance.onerror = () => finish(true);
    speech.current = utterance;
    setAudioError(false);
    setPlaying(true);
    window.speechSynthesis.speak(utterance);
  }

  return (
    <section id="sample-debate" className="landing-debate-preview" aria-labelledby="preview-title" tabIndex={-1}>
      <div className="landing-preview-copy">
        <h2 id="preview-title">Go a round <em>with the book.</em></h2>
        <p>Pick a question. Read the reply, then see what you’d say back.</p>
        <div className="landing-prompts" role="group" aria-label="Sample questions">
          {exchanges.map(({ label, bookTitle }, index) => (
            <button key={label} type="button" aria-pressed={selected === index} onClick={() => selectPrompt(index)}>
              <span>{label}<small>{bookTitle}</small></span>
              {selected === index ? <Check size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>
      </div>
      <div className="landing-folio" data-edition={exchange.bookId} data-speaking={playing}>
        <div className="landing-folio-heading">
          <BookOpen size={16} aria-hidden="true" />
          <cite>{exchange.bookTitle}</cite>
          <span>Sample debate</span>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <div key={exchange.label} className="landing-folio-spread">
            <div className="landing-folio-page landing-folio-reader">
              <span><Mic size={15} aria-hidden="true" /> The reader</span>
              <p>“{exchange.question}”</p>
            </div>
            <div className="landing-folio-page landing-folio-reply">
              <span><AudioLines size={16} aria-hidden="true" /> {exchange.perspective}</span>
              <p>{exchange.answer}</p>
            </div>
          </div>
        </div>
        <div className="landing-folio-controls">
          {"speechSynthesis" in window && "SpeechSynthesisUtterance" in window && <>
            <button type="button" onClick={playReply}>
              {playing ? <Square size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
              {playing ? "Stop playback" : "Listen to the reply"}
            </button>
            <span role="status">{audioError ? "Voice playback is unavailable." : "Browser voice preview"}</span>
          </>}
          {book && (
            <button type="button" className="landing-folio-explore" onClick={() => onExplore(book)}>
              Explore this book <ArrowRight size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function Home() {
  const [navigationOpen, setNavigationOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const navigationButton = useRef<HTMLButtonElement>(null);
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const { story, stage, chapter, showChapters } = useBookScroll(!prefersReducedMotion);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [hasSarvamKey, setHasSarvamKey] = useState<boolean | null>(null);
  const [catalog, setCatalog] = useState<Book[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<"loading" | "ready" | "error">("loading");
  const [catalogTab, setCatalogTab] = useState<CatalogTab>("all");
  const [catalogQuery, setCatalogQuery] = useState("");
  const [showAllBooks, setShowAllBooks] = useState(false);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const bookDialog = useRef<HTMLElement>(null);
  const [showKeyReminder, setShowKeyReminder] = useState(false);
  const [reminderDismissed, setReminderDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem(KEY_REMINDER_DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!navigationOpen) return;
    headerRef.current?.querySelector<HTMLElement>(".landing-site-nav a")?.focus();
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) {
        setNavigationOpen(false);
      }
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNavigationOpen(false);
        navigationButton.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [navigationOpen]);

  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/catalog", { signal: abort.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Catalog unavailable");
        return res.json();
      })
      .then((data: unknown) => {
        if (abort.signal.aborted) return;
        if (!Array.isArray(data)) throw new Error("Invalid catalog");
        setCatalog(data as Book[]);
        setCatalogStatus("ready");
      })
      .catch(() => {
        if (!abort.signal.aborted) setCatalogStatus("error");
      });

    fetch("/api/auth/me", { signal: abort.signal })
      .then((res) => (res.ok ? (res.json() as Promise<AuthSessionResponse>) : null))
      .then((me) => {
        if (abort.signal.aborted || !me?.authenticated || !me.user) return;
        setUser(me.user);
        return fetch("/api/settings/sarvam-key", { signal: abort.signal })
          .then((res) => (res.ok ? (res.json() as Promise<SarvamKeyStatus>) : null))
          .then((status) => {
            if (!abort.signal.aborted && status) setHasSarvamKey(status.configured);
          });
      })
      .catch(() => {});

    return () => abort.abort();
  }, []);

  useEffect(() => {
    if (!selectedBook) return;
    const dialog = bookDialog.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.querySelector<HTMLElement>("button")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedBook(null);
      if (event.key !== "Tab") return;
      const controls = dialog.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]");
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [selectedBook]);

  const filteredBooks = useMemo(() => {
    const searchKey = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const query = searchKey(catalogQuery.trim());
    return catalog.filter(book =>
      matchesCatalogTab(book, catalogTab) && searchKey(`${book.title} ${book.author}`).includes(query)
    );
  }, [catalog, catalogTab, catalogQuery]);
  const visibleBooks = showAllBooks ? filteredBooks : filteredBooks.slice(0, 12);
  const missingKeyForUser = Boolean(user && hasSarvamKey === false);

  function openBookPreview(book: Book) {
    setSelectedBook(book);
    if (missingKeyForUser && !reminderDismissed) {
      setShowKeyReminder(true);
    }
  }

  function dismissKeyReminder() {
    setShowKeyReminder(false);
    setReminderDismissed(true);
    try {
      window.sessionStorage.setItem(KEY_REMINDER_DISMISS_KEY, "1");
    } catch {
      // ignore storage errors
    }
  }

  return (
    <div className="landing" data-motion="on">
      <a className="landing-skip" href="#landing-content">Skip to content</a>
      <header className="landing-header" ref={headerRef}>
        <a className="landing-brand" href="/" aria-label="Shruti home">
          <span className="landing-brand-mark" aria-hidden="true"><BookOpen size={21} strokeWidth={1.6} /></span>
          Shruti
        </a>
        <nav id="landing-navigation" className="landing-site-nav" aria-label="Homepage navigation" data-open={navigationOpen}>
          <a href="#books" onClick={() => setNavigationOpen(false)}>Books</a>
          <a href="#sample-debate" onClick={() => setNavigationOpen(false)}>Sample debate</a>
        </nav>
        <div className="landing-header-actions">
          <div className="landing-account-actions">
            {user ? (
              <>
                <LibraryLink className="landing-cta-outline">Library</LibraryLink>
                <a
                  className="landing-avatar-btn"
                  href="/app/#/profile"
                  aria-label={`Open profile for @${user.username}`}
                  title={`@${user.username} — Profile & settings`}
                >
                  {(user.username[0] || "R").toUpperCase()}
                </a>
              </>
            ) : (
              <>
                <a className="landing-auth-outline" href="/app/#/login">
                  <LogIn size={14} aria-hidden="true" /> Sign in
                </a>
                <a className="landing-cta landing-auth-link" href="/app/#/register">
                  <UserPlus size={14} aria-hidden="true" /> Register
                </a>
              </>
            )}
          </div>
          <button ref={navigationButton} type="button" className="landing-menu"
            aria-label={navigationOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={navigationOpen} aria-controls="landing-navigation"
            onClick={() => setNavigationOpen(open => !open)}>
            {navigationOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <nav className="landing-chapter-rail" aria-label="Story chapters" hidden={!showChapters}>
        {chapters.map(({ label, destination }, index) => (
          <a key={destination} href={destination} aria-current={chapter === index ? "location" : undefined}>
            <span>{label}</span><i aria-hidden="true" />
          </a>
        ))}
      </nav>

      <main id="landing-content" tabIndex={-1}>
        <div ref={story} className="landing-story">
          <div ref={stage} className="landing-stage" aria-hidden="true">
            <div className="landing-stage-light" />
            <div className="landing-stage-reading-light" />
            <div className="landing-orbit" />
            <div className="landing-book-position">
              <div className="landing-book-shadow" />
              <BookArt />
            </div>
            <div className="landing-motes">
              {motes.map((mote, index) => (
                <i
                  key={index}
                  style={{
                    left: `${mote.x}%`,
                    top: `${mote.y}%`,
                    width: `${mote.size}px`,
                    height: `${mote.size}px`,
                    animationDelay: `${mote.delay}s`,
                    animationDuration: `${mote.dur}s`,
                  }}
                />
              ))}
            </div>
            <div className="landing-loose-pages">
              {leaves.map(leaf => (
                <i key={leaf.x} style={{
                  left: `${leaf.x}%`,
                  top: `${leaf.y}%`,
                  width: `${leaf.size}px`,
                  "--leaf-angle": `${leaf.angle}deg`,
                  "--leaf-speed": leaf.speed,
                } as CSSProperties} />
              ))}
            </div>
          </div>

          <div className="landing-chapters">
            <section id="cover" className="landing-chapter landing-intro" aria-labelledby="landing-title">
              <div className="landing-chapter-copy">
                <h1 id="landing-title">Some books<br /><em>talk back.</em></h1>
                <p>Read a book, listen to it, and debate its central thesis aloud with a reply from the author’s perspective.</p>
                <div className="landing-hero-actions">
                  <a className="landing-cta" href="#sample-debate"><Mic size={17} aria-hidden="true" /> Try a sample debate</a>
                  <a className="landing-text-link" href={library}>Explore the library <ArrowRight size={16} aria-hidden="true" /></a>
                </div>
              </div>
              <a className="landing-scroll-cue" href="#open-book">
                <Bookmark size={15} strokeWidth={1.6} aria-hidden="true" />
                Open the book <ArrowDown className="landing-scroll-arrow" size={15} aria-hidden="true" />
              </a>
            </section>

            <section id="open-book" className="landing-chapter landing-open-chapter" aria-labelledby="open-title">
              <div className="landing-open-caption">
                <h2 id="open-title">What would the book say?</h2>
                <a href="#voices">Listen closer <ArrowDown size={15} aria-hidden="true" /></a>
              </div>
            </section>

            <section id="voices" className="landing-chapter landing-open-chapter" aria-labelledby="voices-title">
              <div className="landing-open-caption">
                <h2 id="voices-title">Every voice &amp; mood, alive.</h2>
                <a href="#how-it-works">Turn the chapters <ArrowDown size={15} aria-hidden="true" /></a>
              </div>
            </section>

            <section id="how-it-works" className="landing-chapter landing-open-chapter" aria-labelledby="how-title">
              <div className="landing-open-caption">
                <h2 id="how-title">Read, listen, and push back.</h2>
                <a href="#your-turn">Turn the page <ArrowDown size={15} aria-hidden="true" /></a>
              </div>
            </section>

            <section id="your-turn" className="landing-chapter landing-final" aria-labelledby="turn-title">
              <div className="landing-chapter-copy">
                <h2 id="turn-title">The next page<br /><em>is yours.</em></h2>
                <a className="landing-cta" href="#sample-debate">Try a sample debate <ArrowDown size={17} aria-hidden="true" /></a>
              </div>
            </section>
          </div>
        </div>
        <DebatePreview catalog={catalog} onExplore={openBookPreview} />

        <section id="books" className="landing-books" aria-labelledby="books-title" tabIndex={-1}>
          <div className="landing-books-head">
            <div>
              <h2 id="books-title">Books you can <em>explore right now.</em></h2>
              <p>
                Click any book to preview its ideas. Sign in or create a free account to unlock
                narration, translation, and live voice debates.
              </p>
            </div>
          </div>
          <div className="landing-catalog-tools">
            <div className="landing-books-tabs" role="group" aria-label="Filter books by collection">
              {(
                [
                  ["all", "All"],
                  ["modern", "Modern"],
                  ["classics", "Classics"],
                  ["sacred", "Sacred texts"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={catalogTab === key}
                  className={catalogTab === key ? "active" : ""}
                  onClick={() => {
                    setCatalogTab(key);
                    setShowAllBooks(false);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="landing-book-search">
              <Search size={16} aria-hidden="true" />
              <input
                id="books-search"
                name="books-search"
                type="search"
                aria-label="Search books by title or author"
                placeholder="Search title or author"
                value={catalogQuery}
                onChange={event => {
                  setCatalogQuery(event.target.value);
                  setShowAllBooks(false);
                }}
              />
            </label>
          </div>

          {visibleBooks.length > 0 ? (
            <div className="landing-books-grid">
              {visibleBooks.map((book) => (
                <button
                  key={book.id}
                  type="button"
                  className="landing-book-card"
                  onClick={() => openBookPreview(book)}
                >
                  <div
                    className={`landing-book-card-cover${book.collection === "sacred" || book.coverIndex !== undefined ? " square-art" : ""}`}
                  >
                    <LandingBookArtwork book={book} />
                  </div>
                  <div className="landing-book-card-copy">
                    <span className="landing-book-card-genre">{book.genre}</span>
                    <strong>{book.title}</strong>
                    <small>{book.author}</small>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="landing-books-empty" role="status">
              {catalogStatus === "loading" ? "Loading available books…" :
                catalogStatus === "error" ? "The catalog is temporarily unavailable." :
                  "No books match these filters."}
            </p>
          )}

          {filteredBooks.length > 12 && (
            <div className="landing-books-more">
              <button
                type="button"
                className="landing-auth-outline"
                onClick={() => setShowAllBooks((prev) => !prev)}
              >
                {showAllBooks ? "Show fewer books" : `Show all ${filteredBooks.length} books`}
              </button>
            </div>
          )}
        </section>

        <section id="enter-library" className="landing-library" aria-labelledby="shelf-title">
          <div>
            <h2 id="shelf-title">Find a book worth <em>arguing with.</em></h2>
            <p>Choose from the library or bring your own PDF.</p>
            <LibraryLink>{user ? "Enter the library" : "Sign in to start"}</LibraryLink>
          </div>
          <div className="landing-shelf">
            {shelf.map(({ cover, title }) => <img key={cover} src={`/covers/${cover}`} alt={title} width="168" height="236" loading="lazy" />)}
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <a className="landing-brand" href="/"><BookOpen size={23} aria-hidden="true" /> Shruti</a>
        <a href={library}>Library <ArrowRight size={15} aria-hidden="true" /></a>
      </footer>

      {selectedBook && (
        <div
          className="landing-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedBook(null);
          }}
        >
          <section
            ref={bookDialog}
            className="landing-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="landing-book-modal-title"
          >
            <button
              type="button"
              className="landing-modal-close"
              aria-label="Close book preview"
              onClick={() => setSelectedBook(null)}
            >
              <X size={18} />
            </button>
            <div
              className={`landing-modal-cover${selectedBook.collection === "sacred" || selectedBook.coverIndex !== undefined ? " square-art" : ""}`}
            >
              <LandingBookArtwork book={selectedBook} />
            </div>
            <div className="landing-modal-body">
              <span className="landing-book-card-genre">{selectedBook.genre}</span>
              <h2 id="landing-book-modal-title">{selectedBook.title}</h2>
              <p className="landing-modal-author">{selectedBook.author}</p>
              <p className="landing-modal-thesis">{selectedBook.thesis}</p>

              {missingKeyForUser && (
                <div className="landing-key-reminder" role="status">
                  <KeyRound size={15} aria-hidden="true" />
                  <div>
                    <strong>No Sarvam API key added yet.</strong>{" "}
                    Add your own key in Profile for live AI narration and voice debates, or keep
                    using free browser narration.
                    <a href="/app/#/profile">Add API key</a>
                  </div>
                </div>
              )}

              {user ? (
                <div className="landing-modal-actions">
                  <a
                    className="landing-cta"
                    href={`/app/#/story/${encodeURIComponent(selectedBook.id)}`}
                  >
                    <Headphones size={16} aria-hidden="true" /> Read &amp; listen
                  </a>
                  <a
                    className="landing-auth-outline"
                    href={`/app/#/debate/${encodeURIComponent(selectedBook.id)}`}
                  >
                    <Mic size={16} aria-hidden="true" /> Debate
                  </a>
                </div>
              ) : (
                <div className="landing-modal-gate">
                  <p>
                    <Headphones size={14} aria-hidden="true" /> Sign in or create a free account
                    to hear narration, translate, and debate this book.
                  </p>
                  <div className="landing-modal-actions">
                    <a className="landing-cta" href="/app/#/login">
                      <LogIn size={15} aria-hidden="true" /> Sign in
                    </a>
                    <a className="landing-auth-outline" href="/app/#/register">
                      <UserPlus size={15} aria-hidden="true" /> Register
                    </a>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {showKeyReminder && missingKeyForUser && !selectedBook && (
        <aside className="landing-key-toast" role="status" aria-label="Sarvam API key reminder">
          <KeyRound size={16} aria-hidden="true" />
          <p>
            <strong>Reminder:</strong> Add your Sarvam API key in{" "}
            <a href="/app/#/profile">Profile</a> to unlock live AI narration and voice debates.
          </p>
          <button
            type="button"
            aria-label="Dismiss reminder"
            onClick={dismissKeyReminder}
          >
            <X size={15} />
          </button>
        </aside>
      )}
    </div>
  );
}
