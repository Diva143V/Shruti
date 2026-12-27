import type { Book } from "@book-tale/shared";
import {
  BookOpen,
  GitBranch,
  Keyboard,
  Layers,
  LibraryBig,
  MessagesSquare,
  NotebookPen,
  Palette,
  Search,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useThemeStore } from "../stores/useThemeStore";
import { THEME_OPTIONS } from "../theme";
import { Modal } from "./Modal";

export interface CommandItem {
  id: string;
  label: string;
  subtitle: string;
  group: "Navigate" | "Books" | "Themes" | "Tools";
  icon: typeof BookOpen;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  books,
  onClose,
  onNavigate,
  onOpenBook,
  onDebateBook,
  onOpenShortcuts,
}: {
  open: boolean;
  books: readonly Book[];
  onClose: () => void;
  onNavigate: (hash: string) => void;
  onOpenBook: (book: Book) => void;
  onDebateBook: (book: Book) => void;
  onOpenShortcuts: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const setTheme = useThemeStore((state) => state.setTheme);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: "nav-library",
        label: "Library",
        subtitle: "Browse curated books and uploads",
        group: "Navigate",
        icon: LibraryBig,
        onSelect: () => onNavigate("/library"),
      },
      {
        id: "nav-journal",
        label: "Debate Journal",
        subtitle: "Review saved Socratic conversations",
        group: "Navigate",
        icon: NotebookPen,
        onSelect: () => onNavigate("/journal"),
      },
      {
        id: "nav-flashcards",
        label: "Flashcards (FSRS)",
        subtitle: "Spaced-repetition review queue",
        group: "Navigate",
        icon: Layers,
        onSelect: () => onNavigate("/flashcards"),
      },
      {
        id: "nav-graph",
        label: "Knowledge Graph",
        subtitle: "Explore ideas linking books and debates",
        group: "Navigate",
        icon: GitBranch,
        onSelect: () => onNavigate("/graph"),
      },
      {
        id: "tool-shortcuts",
        label: "Keyboard Shortcuts",
        subtitle: "Show navigation & review hotkeys (?)",
        group: "Tools",
        icon: Keyboard,
        onSelect: () => onOpenShortcuts(),
      },
    ];

    const themeItems: CommandItem[] = THEME_OPTIONS.map((opt) => ({
      id: `theme-${opt.id}`,
      label: `Theme: ${opt.label}`,
      subtitle: opt.description,
      group: "Themes",
      icon: Palette,
      onSelect: () => setTheme(opt.id),
    }));

    const bookItems: CommandItem[] = books.flatMap((book) => [
      {
        id: `read-${book.id}`,
        label: book.title,
        subtitle: `Read · ${book.author} (${book.genre})`,
        group: "Books",
        icon: BookOpen,
        onSelect: () => onOpenBook(book),
      },
      {
        id: `debate-${book.id}`,
        label: `Debate: ${book.title}`,
        subtitle: `Socratic dialogue · ${book.author}`,
        group: "Books",
        icon: MessagesSquare,
        onSelect: () => onDebateBook(book),
      },
    ]);

    return [...base, ...themeItems, ...bookItems];
  }, [books, onDebateBook, onNavigate, onOpenBook, onOpenShortcuts, setTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 18);
    return items
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [items, query]);

  const runItem = (item?: CommandItem) => {
    if (!item) return;
    onClose();
    item.onSelect();
  };

  if (!open) return null;

  const activeItem = filtered[activeIndex];

  return (
    <Modal
      ariaLabelledBy="command-palette-title"
      onClose={onClose}
      className="command-palette"
      initialFocusRef={inputRef}
    >
      <div className="command-palette-search">
        <Search size={17} aria-hidden="true" />
        <label
          id="command-palette-title"
          htmlFor="command-palette-input"
          className="visually-hidden"
        >
          Command palette search
        </label>
        <input
          ref={inputRef}
          id="command-palette-input"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="command-palette-list"
          aria-activedescendant={activeItem ? `palette-opt-${activeItem.id}` : undefined}
          placeholder="Search books, jump to flashcards, switch theme…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIndex((prev) =>
                filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
              );
            } else if (e.key === "Enter") {
              e.preventDefault();
              runItem(filtered[activeIndex]);
            }
          }}
        />
        <button type="button" className="icon-button" aria-label="Close palette" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div id="command-palette-list" className="command-palette-list" role="listbox">
        {filtered.length === 0 ? (
          <div className="command-palette-empty">No matches for “{query}”.</div>
        ) : (
          filtered.map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                id={`palette-opt-${item.id}`}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`command-palette-item${idx === activeIndex ? " is-active" : ""}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => runItem(item)}
              >
                <Icon size={16} aria-hidden="true" />
                <span className="command-palette-text">
                  <strong>{item.label}</strong>
                  <small>{item.subtitle}</small>
                </span>
                <span className="command-palette-group">{item.group}</span>
              </button>
            );
          })
        )}
      </div>
    </Modal>
  );
}
