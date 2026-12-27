import type { MutableRefObject } from "react";
import { ArrowLeft, Brain, ChevronDown, ChevronUp, GitFork, Info, Users } from "lucide-react";
import type { Book, VoiceOptionsResponse, VoiceSettings } from "@book-tale/shared";
import { BookCover } from "../../components/BookCover";
import { ResponsePromptPanel } from "../../components/ResponsePromptPanel";
import { VoiceSettingsPanel } from "../../components/VoiceSettingsPanel";
import { MAX_TURNS } from "./types";

export function DebateSidebar({
  book,
  books,
  connected,
  sidebarOpen,
  userTurnCount,
  memoryEnabled,
  memoryPanelOpen,
  useMemory,
  groupCode,
  validGroupCode,
  voiceReady,
  activeMode,
  voiceOptions,
  effectiveVoiceSettings,
  isAnyBusy,
  responsePrompt,
  bookMoodLabel,
  usingBookVoice,
  stopPreviewRef,
  onOpenContext,
  onToggleMemoryPanel,
  onUpdateUseMemory,
  onUpdateGroupCode,
  onVoiceSettingsChange,
  onBeforePreview,
  onResetBookVoice,
  onResponsePromptChange,
  onSelect,
}: {
  book: Book;
  books: Book[];
  connected: Array<{ book: Book; theme: string }>;
  sidebarOpen: boolean;
  userTurnCount: number;
  memoryEnabled: boolean;
  memoryPanelOpen: boolean;
  useMemory: boolean;
  groupCode: string;
  validGroupCode?: string;
  voiceReady: boolean;
  activeMode: "demo" | "live";
  voiceOptions: VoiceOptionsResponse | null;
  effectiveVoiceSettings: VoiceSettings;
  isAnyBusy: boolean;
  responsePrompt: string;
  bookMoodLabel?: string;
  usingBookVoice: boolean;
  stopPreviewRef: MutableRefObject<(() => void) | null>;
  onOpenContext: () => void;
  onToggleMemoryPanel: () => void;
  onUpdateUseMemory: (next: boolean) => void;
  onUpdateGroupCode: (next: string) => void;
  onVoiceSettingsChange: (next: VoiceSettings) => void;
  onBeforePreview: () => void;
  onResetBookVoice: () => void;
  onResponsePromptChange: (next: string) => void;
  onSelect: (book: Book) => void;
}) {
  return (
    <aside className={`bookshelf${sidebarOpen ? " reader-sidebar-open" : ""}`} aria-label="Bookshelf">
      <div className="sidebar-current">
        <div className="sidebar-cover">
          <BookCover book={book} compact />
        </div>
        <div className="sidebar-current-info">
          <span className="pill pill-genre pill-sm">{book.genre}</span>
          <h2>{book.title}</h2>
          <p>{book.author}</p>
        </div>
        <button type="button" className="outline btn-sm btn-block" onClick={onOpenContext}>
          <Info size={14} /> Book context
        </button>
      </div>

      <div className="session-meter">
        <div className="session-meter-row">
          <span>Session progress</span>
          <strong>
            {userTurnCount} / {MAX_TURNS} turns
          </strong>
        </div>
        <div className="meter-track" aria-hidden="true">
          <div
            className="meter-fill"
            style={{ width: `${Math.min(100, (userTurnCount / MAX_TURNS) * 100)}%` }}
          />
        </div>
      </div>

      {memoryEnabled && (
        <div className="sidebar-memory-box">
          <button
            type="button"
            className="memory-accordion-toggle"
            aria-expanded={memoryPanelOpen}
            onClick={onToggleMemoryPanel}
          >
            <span className="memory-accordion-label">
              <Brain size={13} /> Memory &amp; group
            </span>
            {memoryPanelOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {memoryPanelOpen && (
            <div className="memory-controls">
              <label className="memory-toggle-row">
                <input
                  type="checkbox"
                  id="use-memory-toggle"
                  checked={useMemory}
                  onChange={(event) => onUpdateUseMemory(event.target.checked)}
                />
                <span>Use past debate memory</span>
              </label>
              {book.source === "sample" && (
                <div className="group-code-field">
                  <label htmlFor="group-code-input">
                    <Users size={12} /> Group invite code
                  </label>
                  <input
                    id="group-code-input"
                    name="groupCode"
                    type="text"
                    maxLength={128}
                    placeholder="e.g. sunday-club"
                    value={groupCode}
                    onChange={(event) => onUpdateGroupCode(event.target.value)}
                  />
                  <small>
                    {validGroupCode
                      ? "Group memory active for curated books."
                      : "Enter 4+ chars to share & recall group objections."}
                  </small>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {voiceReady && (
        <VoiceSettingsPanel
          idPrefix="debate"
          activeMode={activeMode}
          voiceOptions={voiceOptions}
          voiceSettings={effectiveVoiceSettings}
          onChange={onVoiceSettingsChange}
          reservedSpeakerId={book.audioProfile ? "sanchita_en_companion" : undefined}
          languageLabel="Language (STT & TTS)"
          previewDisabled={isAnyBusy}
          onBeforePreview={onBeforePreview}
          stopPreviewRef={stopPreviewRef}
          bookMoodLabel={bookMoodLabel}
          usingBookVoice={usingBookVoice}
          onResetBookVoice={onResetBookVoice}
        />
      )}

      <ResponsePromptPanel
        value={responsePrompt}
        onChange={onResponsePromptChange}
        voiceLanguageCode={effectiveVoiceSettings.languageCode}
        disabled={isAnyBusy}
      />

      {connected.length > 0 && (
        <div className="sidebar-connected">
          <span className="eyebrow shelf-eyebrow">
            <GitFork size={11} /> Connected ideas
          </span>
          <div className="sidebar-connected-list">
            {connected.map(({ book: related, theme }) => (
              <button
                type="button"
                key={related.id}
                className="connected-mini-link"
                disabled={isAnyBusy}
                onClick={() => onSelect(related)}
              >
                <strong>{related.title}</strong>
                <small>{theme}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="shelf-section">
        <span className="eyebrow shelf-eyebrow">Switch book</span>
        <div className="shelf-list">
          {books.map((item) => {
            const active = item.id === book.id;
            return (
              <button
                type="button"
                key={item.id}
                disabled={isAnyBusy}
                onClick={() => onSelect(item)}
                className={`shelf-book${active ? " selected" : ""}`}
                aria-current={active ? "true" : undefined}
              >
                <BookCover book={item} compact />
                <span className="shelf-book-copy">
                  <strong>{item.title}</strong>
                  <small>{item.author}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <a className="sidebar-back-link" href="#/library">
        <ArrowLeft size={15} /> Back to library
      </a>
    </aside>
  );
}
