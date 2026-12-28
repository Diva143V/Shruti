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
import { splitNarration } from "./editions";

type SacredTab = "introduction" | "syllabus" | "verses";

const CHAPTER_PAGE_SIZE = 25;
const SYLLABUS_PAGE_SIZE = 36;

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
  const [syllabusGroup, setSyllabusGroup] = useState("");
  const [syllabusPage, setSyllabusPage] = useState(0);
  const [activeEntry, setActiveEntry] = useState<SacredSyllabusEntry | null>(null);
  const [startVerse, setStartVerse] = useState(1);
  const [locus, setLocus] = useState("");
  const [attempt, retry] = useState(0);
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
  const [query, setQuery] = useState("");
  const [searchError, setSearchError] = useState("");
  const searchActive = Boolean(query);

  // Audio playback state per verse locus
  const [playingLocus, setPlayingLocus] = useState<string | null>(null);
  const narrationRef = useRef<AbortController | null>(null);
  const [audioError, setAudioError] = useState("");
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: navigation stops active narration
  useEffect(() => {
    setPlayingLocus(null);
    setAudioError("");
    return () => {
      narrationRef.current?.abort();
      narrationRef.current = null;
    };
  }, [tab, activeEntry, startVerse, locus, query]);

  const loadChapter = useCallback((entry: SacredSyllabusEntry, start = 1) => {
    setActiveEntry(entry);
    setStartVerse(start);
    setTab("verses");
    setQuery("");
    setLocus("");
    setJumpError("");
    retry((value) => value + 1);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt reloads the current selection
  useEffect(() => {
    if (tab !== "verses" || searchActive || (!activeEntry && !locus)) return;
    const controller = new AbortController();
    const { signal } = controller;
    setVersesLoading(true);
    setVerses([]);
    setChapterName(undefined);
    setTotalInChapter(undefined);
    setHasMore(false);
    setVersesSource("visvarupa-live");
    setJumpError("");

    async function load() {
      try {
        if (locus) {
          const { verse } = await getSacredVerse(book.id, locus, signal);
          if (signal.aborted) return;
          setVerses([verse]);
          setChapterName(verse.chapterName);
        } else if (activeEntry) {
          const result = await getSacredChapter(
            book.id,
            {
              path: activeEntry.chapterPath,
              prefix: activeEntry.locusPrefix,
              start: startVerse,
              limit: CHAPTER_PAGE_SIZE,
            },
            signal
          );
          if (signal.aborted) return;
          setVerses(result.verses);
          setChapterName(result.chapterName);
          setTotalInChapter(result.totalInChapter);
          setHasMore(result.hasMore);
          setVersesSource(result.source);
        }
      } catch {
        if (signal.aborted) return;
        if (locus) setJumpError(`Could not load ${locus} from Viśvarūpa.`);
        setVersesSource("offline-or-unavailable");
      } finally {
        if (!signal.aborted) setVersesLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [activeEntry, attempt, book.id, locus, searchActive, startVerse, tab]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: submitting the same query runs it again
  useEffect(() => {
    if (tab !== "verses" || !query) return;
    const controller = new AbortController();
    const { signal } = controller;
    const unavailable = "Canon search could not reach Viśvarūpa.";
    setSearchLoading(true);
    setSearchHits([]);
    setSearchError("");
    void searchSacredCanon(book.id, query, signal)
      .then((result) => {
        if (signal.aborted) return;
        setSearchHits(result.hits);
        if (result.source === "offline-or-unavailable") setSearchError(unavailable);
      })
      .catch(() => {
        if (!signal.aborted) setSearchError(unavailable);
      })
      .finally(() => {
        if (!signal.aborted) setSearchLoading(false);
      });
    return () => controller.abort();
  }, [attempt, book.id, query, tab]);

  function openVerseByLocus(next: string) {
    const match = overview?.syllabus.find(
      (entry) => entry.id === next.slice(0, next.lastIndexOf("."))
    );
    if (match) {
      setActiveEntry(match);
      setStartVerse(1);
    }
    setJumpInput(next);
    setJumpError("");
    setQuery("");
    setLocus(next);
    setTab("verses");
    retry((value) => value + 1);
  }

  function handleJumpSubmit(event: React.FormEvent) {
    event.preventDefault();
    const next = normalizeJumpLocus(jumpInput, activeEntry ?? overview?.syllabus[0]);
    if (!next) {
      setJumpError("Enter a verse number (e.g. 47) or full locus (e.g. bg:2.47).");
      return;
    }
    openVerseByLocus(next);
  }

  function startSearch(raw: string) {
    setSearchInput(raw);
    setQuery(raw.trim());
    setLocus("");
    setJumpError("");
    setTab("verses");
    retry((value) => value + 1);
  }

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    startSearch(searchInput);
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

    setAudioError("");
    const { signal } = controller;
    const spokenText = `${verse.label}. ${verse.speaker ? `${verse.speaker}: ` : ""}${verse.english || verse.devanagari || verse.iast || ""}`;
    try {
      for (const section of splitNarration(spokenText)) {
        let chunks: string[] = [];
        if (live) {
          try {
            ({ chunks } = await speakMessage(section, voice, signal, book.audioProfile?.mood));
          } catch {
            signal.throwIfAborted();
          }
        }
        signal.throwIfAborted();
        if (chunks.length) {
          for (const chunk of chunks) {
            await playChunk(chunk, signal, () => {});
            signal.throwIfAborted();
          }
        } else {
          await speakInBrowser(section, signal, voice, () => {});
          signal.throwIfAborted();
        }
      }
    } catch {
      if (!signal.aborted)
        setAudioError("Narration is unavailable. You can still read this verse.");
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

  const syllabus = useMemo(() => overview?.syllabus ?? [], [overview]);
  const groups = useMemo(() => {
    const grouped = new Map<string, SacredSyllabusEntry[]>();
    for (const entry of syllabus) {
      const name = entry.group ?? book.title;
      const group = grouped.get(name) ?? [];
      group.push(entry);
      grouped.set(name, group);
    }
    return grouped;
  }, [book.title, syllabus]);
  const groupEntries = syllabusGroup ? (groups.get(syllabusGroup) ?? []) : syllabus;
  const syllabusPageCount = Math.max(1, Math.ceil(groupEntries.length / SYLLABUS_PAGE_SIZE));
  const chapterGroup = activeEntry?.group ?? book.title;
  const chapterOptions = groups.get(chapterGroup) ?? syllabus;
  const activeIdx = activeEntry ? syllabus.findIndex((s) => s.id === activeEntry.id) : -1;
  const prevEntry = activeIdx > 0 ? syllabus[activeIdx - 1] : null;
  const nextEntry =
    activeIdx >= 0 && activeIdx < syllabus.length - 1 ? syllabus[activeIdx + 1] : null;

  return (
    <section className="story-reader sacred-reader">
      <header className="story-header sacred-reader-header">
        <p className="eyebrow">Sacred Canon · Live Viśvarūpa Reader</p>
        <h1>{book.title}</h1>
        <p className="story-author">{book.author}</p>
        <p className="story-source">
          {overview?.introduction.tradition ?? "Live Sanskrit, IAST & Public-Domain Translation"}
        </p>
        <div className="sacred-header-actions">
          <a className="outline" href={`#/read/${encodeURIComponent(book.id)}`}>
            <span>Open reading &amp; translation tools</span> <ArrowRight size={15} />
          </a>
          <button type="button" className="outline" onClick={onOpenStudyGuide}>
            <BookOpen size={14} /> <span>6-page study overview</span>
          </button>
        </div>

        <nav className="sacred-tabs" aria-label="Sacred book sections">
          <button
            type="button"
            className={tab === "introduction" ? "primary" : "outline"}
            aria-pressed={tab === "introduction"}
            onClick={() => setTab("introduction")}
          >
            <Compass size={15} /> <span>Introduction</span>
          </button>
          <button
            type="button"
            className={tab === "syllabus" ? "primary" : "outline"}
            aria-pressed={tab === "syllabus"}
            onClick={() => setTab("syllabus")}
          >
            <List size={15} /> <span>Syllabus ({syllabus.length})</span>
          </button>
          <button
            type="button"
            className={tab === "verses" ? "primary" : "outline"}
            aria-pressed={tab === "verses"}
            onClick={() => {
              if (!activeEntry && syllabus[0]) setActiveEntry(syllabus[0]);
              setQuery("");
              setLocus("");
              setTab("verses");
            }}
          >
            <BookOpen size={15} /> <span>Read Verses</span>
          </button>
        </nav>
      </header>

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
                    onClick={() => startSearch(term)}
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
        <section aria-label="Complete chapter index">
          {groups.size > 1 && (
            <label className="sacred-index-control">
              Book or division
              <select
                value={syllabusGroup}
                onChange={(event) => {
                  setSyllabusGroup(event.target.value);
                  setSyllabusPage(0);
                }}
              >
                <option value="">All divisions</option>
                {[...groups].map(([name, entries]) => (
                  <option key={name} value={name}>
                    {name} ({entries.length})
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="sacred-syllabus-grid">
            {groupEntries
              .slice(syllabusPage * SYLLABUS_PAGE_SIZE, (syllabusPage + 1) * SYLLABUS_PAGE_SIZE)
              .map((entry) => (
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
          {syllabusPageCount > 1 && (
            <nav className="sacred-index-control" aria-label="Syllabus pages">
              <button
                type="button"
                className="outline"
                disabled={syllabusPage === 0}
                onClick={() => setSyllabusPage((page) => page - 1)}
              >
                Previous index page
              </button>
              <span aria-live="polite">
                {syllabusPage + 1} of {syllabusPageCount}
              </span>
              <button
                type="button"
                className="outline"
                disabled={syllabusPage + 1 >= syllabusPageCount}
                onClick={() => setSyllabusPage((page) => page + 1)}
              >
                Next index page
              </button>
            </nav>
          )}
        </section>
      )}

      {tab === "verses" && (
        <div className="sacred-verses-workspace">
          <div className="sacred-nav-bar">
            <div className="sacred-chapter-picker">
              {groups.size > 1 && (
                <select
                  className="sacred-division-select"
                  aria-label="Select book or division"
                  value={chapterGroup}
                  onChange={(event) => {
                    const first = groups.get(event.target.value)?.[0];
                    if (first) loadChapter(first);
                  }}
                >
                  {[...groups.keys()].map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Select chapter or section"
                value={activeEntry?.id ?? ""}
                onChange={(e) => {
                  const found = chapterOptions.find((entry) => entry.id === e.target.value);
                  if (found) loadChapter(found, 1);
                }}
              >
                {chapterOptions.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.numberLabel} — {entry.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="outline"
                disabled={!prevEntry}
                onClick={() => prevEntry && loadChapter(prevEntry, 1)}
                aria-label="Previous chapter"
                title="Previous chapter"
              >
                <ArrowLeft size={15} />
              </button>
              <button
                type="button"
                className="outline"
                disabled={!nextEntry}
                onClick={() => nextEntry && loadChapter(nextEntry, 1)}
                aria-label="Next chapter"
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
                placeholder="Jump to verse"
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
                placeholder="Search the canon"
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
          {audioError && (
            <p role="alert" className="error">
              {audioError}
            </p>
          )}

          {searchActive ? (
            <div className="sacred-search-results">
              <div className="sacred-search-head">
                <h2>
                  Canon search: “{query}” ({searchHits.length})
                </h2>
                <button type="button" className="outline" onClick={() => setQuery("")}>
                  Back to chapter
                </button>
              </div>
              {searchLoading && (
                <p className="story-live-status">
                  <LoaderCircle size={15} className="story-loading-icon" /> Searching Viśvarūpa…
                </p>
              )}
              {!searchLoading && searchError && <p role="alert">{searchError}</p>}
              {!searchLoading && !searchError && searchHits.length === 0 && (
                <p>No matches found in {book.title}.</p>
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
                  {locus ? (
                    (chapterName ?? locus)
                  ) : (
                    <>
                      {activeEntry?.numberLabel}
                      {chapterName
                        ? ` · ${chapterName}`
                        : activeEntry
                          ? ` · ${activeEntry.title}`
                          : ""}
                    </>
                  )}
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
                        onClick={() => retry((value) => value + 1)}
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

              {!locus && (startVerse > 1 || hasMore) && (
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
