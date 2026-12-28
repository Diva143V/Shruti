import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileUp,
  Folder,
  FolderInput,
  Loader2,
  Search,
  Upload,
  X,
} from "lucide-react";
import { RESEARCH_UPLOAD_SECTION, type Book } from "@book-tale/shared";
import { request } from "../api";
import { BookCover } from "./BookCover";
import { BookDialog } from "./BookDialog";
import { UploadSectionForm } from "./UploadSectionForm";

const PREFERRED_GENRE_ORDER = [
  "Novels",
  "Thriller & Suspense",
  "Action & Sci-Fi",
  "Romance",
  "Mystery & Satire",
  "Sacred texts",
  "Philosophy",
  "Personal essays",
];
const PAGE_SIZE = 24;

type LibraryTab = "modern" | "classics" | "sacred" | "upload";

function searchKey(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function uploadSectionKey(section: string | null | undefined): string {
  return section?.toLowerCase() ?? "";
}

function bookMatchesTab(book: Book, tab: LibraryTab): boolean {
  if (tab === "upload") return book.source === "upload";
  if (tab === "sacred") return book.source === "sample" && book.collection === "sacred";
  if (tab === "classics") {
    return (
      book.source === "sample" &&
      (book.collection === "classics" || (book.collection === undefined && book.coverIndex !== undefined))
    );
  }
  return (
    book.source === "sample" &&
    (book.collection === "modern" || (book.collection === undefined && book.coverIndex === undefined))
  );
}

export function Library({
  books,
  onUploaded,
  onUpdated,
  onDeleted,
  onStart,
}: {
  books: Book[];
  onUploaded: (book: Book) => void;
  onUpdated: (book: Book) => void;
  onDeleted: (book: Book) => Promise<void>;
  onStart: (book: Book) => void;
}) {
  const [tab, setTab] = useState<LibraryTab>(() => {
    try {
      const saved = window.sessionStorage.getItem("shruti.library.tab");
      if (saved === "modern" || saved === "classics" || saved === "sacred" || saved === "upload") return saved;
    } catch {
      // ignore
    }
    return "modern";
  });
  const [query, setQuery] = useState(() => {
    try {
      return window.sessionStorage.getItem("shruti.library.query") ?? "";
    } catch {
      return "";
    }
  });
  const [genre, setGenre] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem("shruti.library.genre") ?? "All books";
    } catch {
      return "All books";
    }
  });
  const [sort, setSort] = useState<"featured" | "title" | "author">(() => {
    try {
      const saved = window.sessionStorage.getItem("shruti.library.sort");
      if (saved === "featured" || saved === "title" || saved === "author") return saved;
    } catch {
      // ignore
    }
    return "featured";
  });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Book>();
  const [organizing, setOrganizing] = useState<Book>();
  const [section, setSection] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState<{ message: string; book?: Book } | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  const input = useRef<HTMLInputElement>(null);
  const uploadLock = useRef(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    try {
      window.sessionStorage.setItem("shruti.library.tab", tab);
      window.sessionStorage.setItem("shruti.library.query", query);
      window.sessionStorage.setItem("shruti.library.genre", genre);
      window.sessionStorage.setItem("shruti.library.sort", sort);
    } catch {
      // ignore storage errors
    }
  }, [tab, query, genre, sort]);

  const modernCount = useMemo(
    () => books.filter((b) => bookMatchesTab(b, "modern")).length,
    [books]
  );
  const classicsCount = useMemo(
    () => books.filter((b) => bookMatchesTab(b, "classics")).length,
    [books]
  );
  const sacredCount = useMemo(
    () => books.filter((b) => bookMatchesTab(b, "sacred")).length,
    [books]
  );
  const uploads = useMemo(() => books.filter((book) => book.source === "upload"), [books]);
  const sections = useMemo(() => {
    const groups = new Map<string, { label: string; count: number }>();
    for (const book of uploads) {
      const key = uploadSectionKey(book.uploadSection);
      const group = groups.get(key);
      if (group) group.count += 1;
      else groups.set(key, { label: book.uploadSection || "Unfiled", count: 1 });
    }
    return groups;
  }, [uploads]);
  const activeSection = section !== null && sections.has(section) ? section : null;
  const namedSections = [...sections.entries()].filter(([key]) => key !== "").map(([, group]) => group.label);

  const collections: { id: LibraryTab; label: string; count: number }[] = [
    { id: "modern", label: "Modern novels", count: modernCount },
    { id: "classics", label: "Classics", count: classicsCount },
    { id: "sacred", label: "Sacred texts", count: sacredCount },
    { id: "upload", label: "My uploads", count: uploads.length },
  ];

  function selectCollection(collection: LibraryTab) {
    setTab(collection);
    setGenre("All books");
    setPage(1);
    if (collection !== "upload") setOrganizing(undefined);
  }

  const activeGenres = useMemo(() => {
    const present = [...new Set(books.filter((b) => bookMatchesTab(b, tab)).map((b) => b.genre))];
    present.sort((a, b) => {
      const idxA = PREFERRED_GENRE_ORDER.indexOf(a);
      const idxB = PREFERRED_GENRE_ORDER.indexOf(b);
      if (idxA === -1 && idxB === -1) return a.localeCompare(b);
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });
    return ["All books", ...present];
  }, [books, tab]);

  const genreCounts = useMemo(() => {
    const tabBooks = books.filter((b) => bookMatchesTab(b, tab));
    const counts: Record<string, number> = {
      "All books": tabBooks.length,
    };
    for (const book of tabBooks) {
      counts[book.genre] = (counts[book.genre] || 0) + 1;
    }
    return counts;
  }, [books, tab]);

  const filtered = useMemo(() => {
    const q = searchKey(query);
    const list = books.filter((book) => {
      if (!bookMatchesTab(book, tab)) return false;
      if (tab === "upload") {
        if (activeSection !== null && uploadSectionKey(book.uploadSection) !== activeSection) return false;
      } else if (genre !== "All books" && book.genre !== genre) return false;
      if (!q) return true;
      return searchKey(`${book.title} ${book.author} ${book.genre} ${book.uploadSection ?? ""}`).includes(q);
    });
    if (sort === "title") return [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "author") return [...list].sort((a, b) => a.author.localeCompare(b.author));
    return list;
  }, [books, tab, genre, query, sort, activeSection]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const activePage = Math.min(page, totalPages);
  const visible = filtered.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);

  function organize(book: Book) {
    selectCollection("upload");
    setSelected(undefined);
    setOrganizing(book);
  }

  async function saveSection(book: Book, name: string | null) {
    const updated = await request<Book>(`/api/books/${encodeURIComponent(book.id)}/upload-section`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ section: name }),
    });
    onUpdated(updated);
    setOrganizing(undefined);
    setSection(uploadSectionKey(updated.uploadSection));
    setQuery("");
    setPage(1);
    setStatus({ message: `“${updated.title}” is in ${updated.uploadSection ?? "Unfiled"}.`, book: updated });
  }

  async function upload(files: FileList | null) {
    if (uploadLock.current || !files?.length) return;
    setError("");
    setStatus(null);
    if (files.length > 1) {
      setError("Please upload one PDF at a time.");
      return;
    }
    const file = files[0];
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please choose a PDF file.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("Choose a PDF under 20 MB.");
      return;
    }
    uploadLock.current = true;
    setUploading(true);
    setStatus({ message: `Reading "${file.name}", checking cover, and preparing template…` });
    const data = new FormData();
    data.append("file", file);
    try {
      const book = await request<Book>("/api/books/upload", {
        method: "POST",
        body: data,
      });
      onUploaded(book);
      setTab("upload");
      setGenre("All books");
      setQuery("");
      setPage(1);
      setSection(book.uploadSection ? uploadSectionKey(book.uploadSection) : null);
      setOrganizing(book.documentKind === "other" ? book : undefined);
      const message = book.uploadSection === RESEARCH_UPLOAD_SECTION
        ? `Research paper detected. “${book.title}” was added to Research papers.`
        : `“${book.title}” is ready to read or debate.`;
      setStatus({ message, book });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Upload failed. Please try again."
      );
      setStatus(null);
    } finally {
      setUploading(false);
      uploadLock.current = false;
      if (input.current) input.current.value = "";
    }
  }

  function handleDragEnter(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function handleDragOver(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
  }

  function handleDragLeave(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    void upload(event.dataTransfer.files);
  }

  return (
    <main
      className="library-page"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">
            <FileUp size={42} strokeWidth={1.5} />
            <h2>Drop your PDF to add it</h2>
            <p>Text-based PDFs · Up to 20 MB and 600 pages</p>
          </div>
        </div>
      )}

      <input
        ref={input}
        id="pdf-upload-input"
        name="file"
        className="visually-hidden"
        type="file"
        accept=".pdf,application/pdf"
        aria-label="Upload PDF file"
        onChange={(event) => void upload(event.target.files)}
        disabled={uploading}
      />

      <section className="library-hero">
        <div className="hero-copy">
          <h1>Your library</h1>
          <p>Find a book to read, listen to, and debate.</p>
        </div>
        <div className="hero-actions">
          <button
            type="button"
            className="primary upload-primary"
            onClick={() => input.current?.click()}
            disabled={uploading}
          >
            {uploading ? (
              <Loader2 size={18} className="spin" />
            ) : (
              <Upload size={18} />
            )}
            {uploading ? "Processing PDF…" : "Upload PDF"}
          </button>
          <span className="hero-hint">
            Or drag &amp; drop a PDF anywhere · up to 20 MB
          </span>
        </div>
      </section>

      {status && (
        <div
          className={`status-banner${status.book ? " success" : ""}`}
          role="status"
          aria-live="polite"
        >
          <div className="status-banner-content">
            {uploading ? (
              <Loader2 size={18} className="spin" />
            ) : (
              <CheckCircle2 size={18} />
            )}
            <span>{status.message}</span>
          </div>
          <div className="status-banner-actions">
            {status.book && (
              <>
                {!organizing && (
                  <button type="button" className="outline btn-sm" onClick={() => organize(status.book!)}>
                    <FolderInput size={15} aria-hidden="true" /> Move to section
                  </button>
                )}
                <button type="button" className="primary btn-sm" onClick={() => onStart(status.book!)}>
                  Read or listen <ArrowRight size={15} />
                </button>
              </>
            )}
            {!uploading && (
              <button
                type="button"
                className="icon-button"
                aria-label="Dismiss status"
                onClick={() => setStatus(null)}
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="icon-button"
            aria-label="Dismiss error"
            onClick={() => setError("")}
          >
            <X size={17} />
          </button>
        </div>
      )}

      <div className="library-toolbar-top">
        <div className="toolbar-controls">
          <div className="search-box">
            <Search size={17} />
            <input
              id="library-search"
              name="search"
              aria-label="Search by title or author"
              placeholder="Search by title or author"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
            {query && (
              <button
                type="button"
                className="icon-button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setPage(1);
                }}
              >
                <X size={15} />
              </button>
            )}
          </div>

          <select
            id="library-sort"
            name="sort"
            aria-label="Sort books"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as "featured" | "title" | "author");
              setPage(1);
            }}
          >
            <option value="featured">Sort: Featured</option>
            <option value="title">Sort: Title A–Z</option>
            <option value="author">Sort: Author A–Z</option>
          </select>
        </div>
      </div>

      <div className="library-tabs" role="tablist" aria-label="Library collections" onKeyDown={event => {
        const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        const index = collections.findIndex(collection => collection.id === tab);
        const last = collections.length - 1;
        const offsets = { ArrowLeft: -1, ArrowRight: 1 };
        const next = event.key === "Home" ? 0 : event.key === "End" ? last :
          (index + offsets[event.key as keyof typeof offsets] + collections.length) % collections.length;
        selectCollection(collections[next].id);
        event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
      }}>
        {collections.map(collection => (
          <button key={collection.id} type="button" role="tab"
            id={`collection-${collection.id}`} aria-controls="library-results"
            aria-selected={tab === collection.id} tabIndex={tab === collection.id ? 0 : -1}
            className={tab === collection.id ? "active" : ""}
            onClick={() => selectCollection(collection.id)}>
            {collection.label}<span className="tab-count">{collection.count}</span>
          </button>
        ))}
      </div>

      <div id="library-results" role="tabpanel" aria-labelledby={`collection-${tab}`}>
        {tab === "upload" && uploads.length > 0 && (
          <div className="upload-sections">
            {[[null, { label: "All uploads", count: uploads.length }] as const, ...sections.entries()].map(([key, group]) => (
              <button
                key={key === null ? "all" : `section:${key}`}
                type="button"
                aria-pressed={activeSection === key}
                onClick={() => {
                  setSection(key);
                  setPage(1);
                }}
              >
                {key !== null && <Folder size={15} aria-hidden="true" />}
                <span>{group.label}</span>
                <span className="tab-count">{group.count}</span>
              </button>
            ))}
          </div>
        )}
        {tab === "upload" && organizing && (
          <UploadSectionForm
            key={organizing.id}
            book={organizing}
            sections={namedSections}
            onSave={(name) => saveSection(organizing, name)}
            onCancel={() => setOrganizing(undefined)}
          />
        )}
        {tab !== "upload" && activeGenres.length > 2 && (
          <div className="genre-chips">
            {activeGenres.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={genre === value}
                className={genre === value ? "active" : ""}
                onClick={() => {
                  setGenre(value);
                  setPage(1);
                }}
              >
                <span>{value}</span>
                <span className="chip-count">{genreCounts[value] ?? 0}</span>
              </button>
            ))}
          </div>
        )}

        {visible.length > 0 ? (
          <>
            <div className="book-grid">
              {visible.map((book) => (
                <button
                  type="button"
                  className="book-card"
                  key={book.id}
                  onClick={() => setSelected(book)}
                  aria-label={`Explore ${book.title} by ${book.author}`}
                >
                  <div className="cover-wrap">
                    <BookCover book={book} />
                    <div className="cover-scrim" aria-hidden="true">
                      <span className="explore-label">
                        Explore <ArrowRight size={14} />
                      </span>
                    </div>
                  </div>
                  <div className="book-card-meta">
                    <span className="book-card-genre">
                      {book.source === "upload" && book.pageCount
                        ? `${book.documentKind === "research-paper" ? "Research paper" : book.genre} · ${book.pageCount} pp`
                        : book.genre}
                    </span>
                    <h2>{book.title}</h2>
                    <p>{book.author}</p>
                    {tab === "upload" && activeSection === null && book.uploadSection && (
                      <span className="upload-card-section"><Folder size={13} aria-hidden="true" /> {book.uploadSection}</span>
                    )}
                  </div>
                </button>
              ))}
            </div>

            <div className="library-footer">
              <span className="library-count">
                Showing {visible.length} of {filtered.length}{" "}
                {filtered.length === 1 ? "book" : "books"}
                {tab === "sacred"
                  ? " · Live verse links via Viśvarūpa MCP (graph data CC BY 4.0)."
                  : tab === "upload" ? "" : " · Contemporary titles include theme prompts only (no copyrighted text)."}
              </span>
              {totalPages > 1 && (
                <nav className="pagination" aria-label="Book pages">
                  <button
                    type="button"
                    className="outline btn-sm"
                    disabled={activePage === 1}
                    onClick={() => setPage(activePage - 1)}
                  >
                    <ChevronLeft size={15} /> Previous
                  </button>
                  <span className="page-indicator" aria-current="page">
                    Page {activePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="outline btn-sm"
                    disabled={activePage === totalPages}
                    onClick={() => setPage(activePage + 1)}
                  >
                    Next <ChevronRight size={15} />
                  </button>
                </nav>
              )}
            </div>
          </>
        ) : tab === "upload" && !query ? (
          // biome-ignore lint/a11y/useKeyWithClickEvents: inner button handles keyboard upload trigger
          // biome-ignore lint/a11y/noStaticElementInteractions: dropzone convenience click wrapper
          <div
            className="upload-empty-state"
            aria-busy={uploading}
            onClick={() => {
              if (!uploading) input.current?.click();
            }}
          >
            <div className="upload-empty-icon">
              <FileUp size={34} strokeWidth={1.5} />
            </div>
            <h2>Bring your own PDF</h2>
            <p>
              Upload a text-based PDF (up to 20 MB and 600 pages). We’ll retrieve
              relevant passages and cite page numbers as you debate.
            </p>
            <button
              type="button"
              className="primary"
              disabled={uploading}
              onClick={(event) => {
                event.stopPropagation();
                input.current?.click();
              }}
            >
              <Upload size={17} /> Choose a PDF file
            </button>
            <small>Private to you · Unlocked text PDFs only</small>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon">
              <Search size={28} strokeWidth={1.6} />
            </div>
            <h2>No books match your filters</h2>
            <p>Try a different title, author, or genre.</p>
            <button
              type="button"
              className="outline"
              onClick={() => {
                setQuery("");
                setGenre("All books");
                setSection(null);
                setPage(1);
              }}
            >
              Clear filters
            </button>
          </div>
        )}

      </div>

      {selected && (
        <BookDialog
          book={selected}
          books={books}
          onClose={() => setSelected(undefined)}
          onStart={onStart}
          onOrganize={selected.source === "upload" ? organize : undefined}
          onDelete={
            selected.source === "upload"
              ? async (target) => {
                  await onDeleted(target);
                  setStatus({ message: `Deleted "${target.title}" from your uploads.` });
                  setSelected(undefined);
                }
              : undefined
          }
        />
      )}
    </main>
  );
}
