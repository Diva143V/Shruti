import type {
  Book,
  FullSacredVerse,
  SacredCanonHit,
  SacredOverviewResponse,
  SacredSyllabusEntry,
  VoiceSettings,
} from "@book-tale/shared";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Compass,
  ExternalLink,
  List,
  LoaderCircle,
  MessageSquare,
  Search,
  Square,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getSacredChapter,
  getSacredOverview,
  getSacredVerse,
  searchSacredCanon,
  speakMessage,
  writeDebatePassageSeed,
} from "../../api";
import { readBookVoice } from "../../audio/soundPrefs";
import { playChunk, speakInBrowser } from "./audioPlayback";

type SacredTab = "introduction" | "syllabus" | "verses";

const CHAPTER_PAGE_SIZE = 25;

function normalizeJumpLocus(input: string, entry?: SacredSyllabusEntry): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  if (/^[a-z]{2,4}:[a-z0-9.]+$/.test(raw)) return raw;
  if (!entry) return null;
  if (/^\d+$/.test(raw)) return `${entry.locusPrefix}${entry.chapterPath}.${raw}`;
  if (/^[a-z0-9.]+$/.test(raw)) return `${entry.locusPrefix}${raw}`;
  return null;
}

export function SacredBookReader({
  book,
  live,
  onDebate,
  onOpenStudyGuide,
}: {
  book: Book;
  live: boolean;
  onDebate: () => void;
  onOpenStudyGuide: () => void;
}) {
  const [tab, setTab] = useState<SacredTab>("introduction");
  const [overview, setOverview] = useState<SacredOverviewResponse | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [activeEntry, setActiveEntry] = useState<SacredSyllabusEntry | null>(null);
  const [startVerse, setStartVerse] = useState(1);
  const [verses, setVerses] = useState<FullSacredVerse[]>([]);
  const [chapterName, setChapterName] = useState<string | undefined>();
  const [totalInChapter, setTotalInChapter] = useState<number | undefined>();
  const [hasMore, setHasMore] = useState(false);
  const [versesLoading, setVersesLoading] = useState(false);
  const [versesSource, setVersesSource] = useState<"visvarupa-live" | "offline-or-unavailable">(
    "visvarupa-live"
  );

  // Display toggles
  const [showDevanagari, setShowDevanagari] = useState(true);
  const [showIast, setShowIast] = useState(true);
  const [showEnglish, setShowEnglish] = useState(true);
  const [showMeta, setShowMeta] = useState(true);

  // Jump & Search state
  const [jumpInput, setJumpInput] = useState("");
  const [jumpError, setJumpError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchHits, setSearchHits] = useState<SacredCanonHit[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchActive, setSearchActive] = useState(false);

  // Audio playback state per verse locus
  const [playingLocus, setPlayingLocus] = useState<string | null>(null);
  const narrationRef = useRef<AbortController | null>(null);
  const voice: VoiceSettings = useMemo(
    () => ({ ...readBookVoice(book), languageCode: "en-IN" }),
    [book]
  );

  useEffect(() => {
    const controller = new AbortController();
    setOverviewError("");
    void getSacredOverview(book.id, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setOverview(data);
        if (data.syllabus.length > 0) {
          setActiveEntry((prev) => prev ?? data.syllabus[0]);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setOverviewError(err instanceof Error ? err.message : "Could not load sacred overview.");
        }
      });
    return () => controller.abort();
  }, [book.id]);

  useEffect(() => {
    return () => {
      narrationRef.current?.abort();
    };
  }, []);

  const loadChapter = useCallback((entry: SacredSyllabusEntry, start = 1) => {
    setActiveEntry(entry);
    setStartVerse(start);
    setTab("verses");
    setSearchActive(false);
    setJumpError("");
  }, []);

  useEffect(() => {
    if (tab !== "verses" || !activeEntry || searchActive) return;
    const controller = new AbortController();
    setVersesLoading(true);
    void getSacredChapter(
      book.id,
      {
        path: activeEntry.chapterPath,
        prefix: activeEntry.locusPrefix,
        start: startVerse,
        limit: CHAPTER_PAGE_SIZE,
      },
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setVerses(res.verses);
        setChapterName(res.chapterName);
        setTotalInChapter(res.totalInChapter);
        setHasMore(res.hasMore);
        setVersesSource(res.source);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setVerses([]);
          setHasMore(false);
          setVersesSource("offline-or-unavailable");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setVersesLoading(false);
      });
    return () => controller.abort();
  }, [activeEntry, book.id, searchActive, startVerse, tab]);

  async function handleJumpSubmit(event: React.FormEvent) {
    event.preventDefault();
    const locus = normalizeJumpLocus(jumpInput, activeEntry ?? overview?.syllabus[0]);
    if (!locus) {
      setJumpError("Enter a verse number (e.g. 47) or full locus (e.g. bg:2.47).");
      return;
    }
    setJumpError("");
    setVersesLoading(true);
    setTab("verses");
    setSearchActive(false);
    try {
      const { verse } = await getSacredVerse(book.id, locus);
      setVerses([verse]);
      setChapterName(verse.chapterName);
      setTotalInChapter(verse.chapterTotalVerses);
      setHasMore(false);
      setVersesSource("visvarupa-live");
    } catch {
      setJumpError(`Could not find ${locus} in Viśvarūpa.`);
    } finally {
      setVersesLoading(false);
    }
  }

  async function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const q = searchInput.trim();
    if (!q) {
      setSearchActive(false);
      return;
    }
    setSearchLoading(true);
    setSearchActive(true);
    setTab("verses");
    try {
      const res = await searchSacredCanon(book.id, q);
      setSearchHits(res.hits);
    } catch {
      setSearchHits([]);
    } finally {
      setSearchLoading(false);
    }
  }

  async function openVerseByLocus(locus: string) {
    setJumpInput(locus);
    setJumpError("");
    setSearchActive(false);
    setTab("verses");
    setVersesLoading(true);
    try {
      const { verse } = await getSacredVerse(book.id, locus);
      setVerses([verse]);
      setChapterName(verse.chapterName);
      setTotalInChapter(verse.chapterTotalVerses);
      setHasMore(false);
      setVersesSource("visvarupa-live");
    } catch {
      setJumpError(`Could not load ${locus} live.`);
    } finally {
      setVersesLoading(false);
    }
  }

  async function toggleSpeakVerse(verse: FullSacredVerse) {
    if (playingLocus === verse.locus) {
      narrationRef.current?.abort();
      narrationRef.current = null;
      setPlayingLocus(null);
      return;
    }
    narrationRef.current?.abort();
    const controller = new AbortController();
    narrationRef.current = controller;
    setPlayingLocus(verse.locus);

    const spokenText = `${verse.label}. ${verse.speaker ? `${verse.speaker}: ` : ""}${verse.english}`;
    try {
      let chunks: string[] = [];
      if (live) {
        ({ chunks } = await speakMessage(
          spokenText,
          voice,
          controller.signal,
          book.audioProfile?.mood
        ));
      }
      if (chunks.length > 0) {
        for (const chunk of chunks) {
          controller.signal.throwIfAborted();
          await playChunk(chunk, controller.signal, () => {});
        }
      } else {
        await speakInBrowser(spokenText, controller.signal, voice, () => {});
      }
    } catch {
      // cancelled or playback failed
    } finally {
      if (narrationRef.current === controller) {
        narrationRef.current = null;
        setPlayingLocus(null);
      }
    }
  }

  function debateVerse(verse: FullSacredVerse) {
    narrationRef.current?.abort();
    writeDebatePassageSeed({
      bookId: book.id,
      label: `${verse.label} (${verse.locus})`,
      text: verse.english,
      source: "original",
    });
    onDebate();
  }

  const syllabus = overview?.syllabus ?? [];
  const activeIdx = activeEntry ? syllabus.findIndex((s) => s.id === activeEntry.id) : -1;
  const prevEntry = activeIdx > 0 ? syllabus[activeIdx - 1] : null;
  const nextEntry =
    activeIdx >= 0 && activeIdx < syllabus.length - 1 ? syllabus[activeIdx + 1] : null;

  return (
    <section className="story-reader sacred-reader">
      <header className="story-header">
        <p className="eyebrow">Sacred Canon · Live Viśvarūpa Reader</p>
        <h1>{book.title}</h1>
        <p className="story-author">{book.author}</p>
        <p className="story-source">
          {overview?.introduction.tradition ?? "Live Sanskrit, IAST & Public-Domain Translation"}
        </p>
        <div className="story-header-links">
          <a className="story-back" href={`#/read/${encodeURIComponent(book.id)}`}>
            Open reading & translation tools <ArrowRight size={15} />
          </a>
          <button type="button" className="outline sacred-guide-btn" onClick={onOpenStudyGuide}>
            <BookOpen size={14} /> 6-page study overview
          </button>
        </div>
      </header>

      <nav className="sacred-tabs" aria-label="Sacred book sections">
        <button
          type="button"
          className={tab === "introduction" ? "primary" : "outline"}
          onClick={() => setTab("introduction")}
        >
          <Compass size={15} /> Introduction
        </button>
        <button
          type="button"
          className={tab === "syllabus" ? "primary" : "outline"}
          onClick={() => setTab("syllabus")}
        >
          <List size={15} /> Syllabus ({syllabus.length})
        </button>
        <button
          type="button"
          className={tab === "verses" ? "primary" : "outline"}
          onClick={() => {
            if (!activeEntry && syllabus[0]) setActiveEntry(syllabus[0]);
            setSearchActive(false);
            setTab("verses");
          }}
        >
          <BookOpen size={15} /> Read Verses
        </button>
      </nav>

      {overviewError && <p className="error">{overviewError}</p>}

      {tab === "introduction" && overview && (
        <article className="story-sheet sacred-intro">
          <p className="story-citation">
            {overview.introduction.edition} · {overview.introduction.verseCountLabel}
          </p>
          <h2>Introduction & Core Teaching</h2>
          <p>{overview.introduction.thesis}</p>
          <p className="sacred-scope-note">{overview.introduction.scopeNote}</p>

          {overview.introduction.keyConcepts.length > 0 && (
            <div className="sacred-concepts">
              <h3>Key Concepts</h3>
              <div className="sacred-chip-row">
                {overview.introduction.keyConcepts.map((term) => (
                  <button
                    key={term}
                    type="button"
                    className="sacred-chip"
                    onClick={() => {
                      setSearchInput(term);
                      void searchSacredCanon(book.id, term).then((res) => {
                        setSearchHits(res.hits);
                        setSearchActive(true);
                        setTab("verses");
                      });
                    }}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {overview.introduction.claims.length > 0 && (
            <div className="sacred-claims">
              <h3>Central Philosophical Inquiries</h3>
              <ul>
                {overview.introduction.claims.map((claim) => (
                  <li key={claim.id}>
                    <strong>{claim.statement}</strong>
                    {claim.counterPrompt && <p>{claim.counterPrompt}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="sacred-intro-actions">
            {syllabus[0] && (
              <button type="button" className="primary" onClick={() => loadChapter(syllabus[0], 1)}>
                Start {syllabus[0].numberLabel}: {syllabus[0].title} <ArrowRight size={16} />
              </button>
            )}
            <button type="button" className="outline" onClick={() => setTab("syllabus")}>
              Browse full syllabus
            </button>
          </div>
        </article>
      )}

      {tab === "syllabus" && (
        <div className="sacred-syllabus-grid">
          {syllabus.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`sacred-syllabus-card ${activeEntry?.id === entry.id ? "is-active" : ""}`}
              onClick={() => loadChapter(entry, 1)}
            >
              <span className="sacred-syllabus-num">
                {entry.group ? `${entry.group} · ` : ""}
                {entry.numberLabel}
              </span>
              <strong>{entry.title}</strong>
              {entry.subtitle && <span className="sacred-syllabus-sub">{entry.subtitle}</span>}
              {entry.estimatedVerses && (
                <span className="sacred-syllabus-count">{entry.estimatedVerses} verses</span>
              )}
            </button>
          ))}
        </div>
      )}

      {tab === "verses" && (
        <div className="sacred-verses-workspace">
          <div className="sacred-nav-bar">
            <div className="sacred-chapter-picker">
              <button
                type="button"
                className="outline"
                disabled={!prevEntry}
                onClick={() => prevEntry && loadChapter(prevEntry, 1)}
                title="Previous chapter"
              >
                <ArrowLeft size={15} />
              </button>
              <select
                aria-label="Select chapter or section"
                value={activeEntry?.id ?? ""}
                onChange={(e) => {
                  const found = syllabus.find((s) => s.id === e.target.value);
                  if (found) loadChapter(found, 1);
                }}
              >
                {syllabus.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.numberLabel} — {entry.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="outline"
                disabled={!nextEntry}
                onClick={() => nextEntry && loadChapter(nextEntry, 1)}
                title="Next chapter"
              >
                <ArrowRight size={15} />
              </button>
            </div>

            <form className="sacred-jump-form" onSubmit={(e) => void handleJumpSubmit(e)}>
              <input
                type="text"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="Jump verse (e.g. 47 or bg:2.47)"
                aria-label="Jump to verse or locus"
              />
              <button type="submit" className="outline">
                Go
              </button>
            </form>

            <form className="sacred-search-form" onSubmit={(e) => void handleSearchSubmit(e)}>
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search figures, concepts, episodes…"
                aria-label="Search sacred canon"
              />
              <button type="submit" className="outline">
                <Search size={14} /> Search
              </button>
            </form>
          </div>

          <div className="sacred-display-toggles">
            <label>
              <input
                type="checkbox"
                checked={showDevanagari}
                onChange={(e) => setShowDevanagari(e.target.checked)}
              />{" "}
              Devanāgarī
            </label>
            <label>
              <input
                type="checkbox"
                checked={showIast}
                onChange={(e) => setShowIast(e.target.checked)}
              />{" "}
              IAST
            </label>
            <label>
              <input
                type="checkbox"
                checked={showEnglish}
                onChange={(e) => setShowEnglish(e.target.checked)}
              />{" "}
              English
            </label>
            <label>
              <input
                type="checkbox"
                checked={showMeta}
                onChange={(e) => setShowMeta(e.target.checked)}
              />{" "}
              Speaker & Entities
            </label>
          </div>

          {jumpError && <p className="error">{jumpError}</p>}

          {searchActive ? (
            <div className="sacred-search-results">
              <div className="sacred-search-head">
                <h2>
                  Canon search: “{searchInput}” ({searchHits.length})
                </h2>
                <button type="button" className="outline" onClick={() => setSearchActive(false)}>
                  Back to chapter
                </button>
              </div>
              {searchLoading && (
                <p className="story-live-status">
                  <LoaderCircle size={15} className="story-loading-icon" /> Searching Viśvarūpa…
                </p>
              )}
              {!searchLoading && searchHits.length === 0 && (
                <p>No matches found in {book.title} (or Viśvarūpa is currently offline).</p>
              )}
              <div className="sacred-hit-list">
                {searchHits.map((hit) => (
                  <div key={hit.id} className="sacred-hit-card">
                    <div>
                      <strong>{hit.label}</strong>
                      {hit.kind && <span className="sacred-kind-pill">{hit.kind}</span>}
                      {hit.locus && <code>{hit.locus}</code>}
                    </div>
                    <div className="sacred-hit-actions">
                      {hit.locus && (
                        <button
                          type="button"
                          className="primary"
                          onClick={() => void openVerseByLocus(hit.locus!)}
                        >
                          Read verse
                        </button>
                      )}
                      <a href={hit.url} target="_blank" rel="noopener noreferrer">
                        Viśvarūpa <ExternalLink size={13} />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="sacred-chapter-banner">
                <h2>
                  {activeEntry?.numberLabel}
                  {chapterName ? ` · ${chapterName}` : activeEntry ? ` · ${activeEntry.title}` : ""}
                </h2>
                {totalInChapter && (
                  <span>
                    {verses.length === 1 && verses[0]?.sectionAligned
                      ? `Section-aligned English (${totalInChapter} verses in section)`
                      : `Verses ${startVerse}–${Math.min(totalInChapter, startVerse + verses.length - 1)} of ${totalInChapter}`}
                  </span>
                )}
              </div>

              {versesLoading && (
                <div className="sacred-loading">
                  <LoaderCircle size={18} className="story-loading-icon" /> Loading live verses from
                  Viśvarūpa…
                </div>
              )}

              {!versesLoading &&
                versesSource === "offline-or-unavailable" &&
                verses.length === 0 && (
                  <div className="story-sheet story-empty">
                    <p>
                      Live verses could not be reached right now (you may be offline or Viśvarūpa
                      timed out).
                    </p>
                    <div className="sacred-intro-actions">
                      <button
                        type="button"
                        className="primary"
                        onClick={() => activeEntry && loadChapter(activeEntry, startVerse)}
                      >
                        Retry live load
                      </button>
                      <button type="button" className="outline" onClick={onOpenStudyGuide}>
                        Open offline 6-page study guide
                      </button>
                    </div>
                  </div>
                )}

              <div className="sacred-verse-list">
                {verses.map((v) => (
                  <article key={v.locus} className="sacred-verse-card">
                    <header className="sacred-verse-head">
                      <span className="sacred-verse-locus">
                        {v.sectionAligned && v.sectionTitle ? v.sectionTitle : v.label}
                      </span>
                      {v.sectionAligned && (
                        <span className="sacred-speaker-pill">Section-aligned English</span>
                      )}
                      {showMeta && v.speaker && (
                        <span className="sacred-speaker-pill">{v.speaker}</span>
                      )}
                      <a
                        className="sacred-ext-link"
                        href={v.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {v.sectionAligned ? "Read full section on Viśvarūpa" : v.locus}{" "}
                        <ExternalLink size={12} />
                      </a>
                    </header>

                    {showDevanagari && v.devanagari && (
                      <blockquote className="sacred-devanagari" lang="sa">
                        {v.devanagari}
                      </blockquote>
                    )}
                    {showIast && v.iast && <p className="sacred-iast">{v.iast}</p>}
                    {showEnglish && v.english && (
                      <div className="sacred-english">
                        <p>{v.english}</p>
                        {v.englishAttribution && (
                          <span className="sacred-attribution">{v.englishAttribution}</span>
                        )}
                      </div>
                    )}

                    {showMeta && (v.entities.length > 0 || v.parallels.length > 0) && (
                      <div className="sacred-verse-links">
                        {v.entities.map((ent) => (
                          <a
                            key={ent.url}
                            href={ent.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="sacred-entity-chip"
                          >
                            {ent.label}
                          </a>
                        ))}
                        {v.parallels.map((par) => (
                          <a
                            key={par.locus}
                            href={par.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="sacred-parallel-chip"
                          >
                            Parallel: {par.label}
                          </a>
                        ))}
                      </div>
                    )}

                    <footer className="sacred-verse-actions">
                      <button
                        type="button"
                        className="outline"
                        onClick={() => void toggleSpeakVerse(v)}
                      >
                        {playingLocus === v.locus ? <Square size={13} /> : <Volume2 size={13} />}
                        {playingLocus === v.locus ? "Stop" : "Listen"}
                      </button>
                      <button type="button" className="outline" onClick={() => debateVerse(v)}>
                        <MessageSquare size={13} /> Debate this verse
                      </button>
                    </footer>
                  </article>
                ))}
              </div>

              {(startVerse > 1 || hasMore) && (
                <div className="sacred-pager">
                  <button
                    type="button"
                    className="outline"
                    disabled={startVerse <= 1 || versesLoading}
                    onClick={() => setStartVerse((s) => Math.max(1, s - CHAPTER_PAGE_SIZE))}
                  >
                    <ArrowLeft size={15} /> Previous {CHAPTER_PAGE_SIZE}
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={!hasMore || versesLoading}
                    onClick={() => setStartVerse((s) => s + CHAPTER_PAGE_SIZE)}
                  >
                    Next {CHAPTER_PAGE_SIZE} <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
