import { X } from "lucide-react";
import { Modal } from "./Modal";

const SHORTCUTS: ReadonlyArray<{ keys: string[]; action: string }> = [
  { keys: ["Ctrl / Cmd", "K"], action: "Open Command Palette & Quick Search" },
  { keys: ["?"], action: "Show keyboard shortcuts" },
  { keys: ["Esc"], action: "Close active dialog, palette, or modal" },
  { keys: ["Tab", "Shift+Tab"], action: "Cycle focus inside modals" },
  { keys: ["Enter"], action: "Send debate message (Shift+Enter for new line)" },
  { keys: ["Space"], action: "Reveal flashcard answer during review" },
  { keys: ["1 / 2 / 3 / 4"], action: "Rate flashcard (Again / Hard / Good / Easy)" },
];

export function KeyboardShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <Modal ariaLabelledBy="shortcuts-modal-title" onClose={onClose} className="v2-modal">
      <div className="v2-modal-head">
        <h2 id="shortcuts-modal-title">Keyboard Shortcuts</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close shortcuts"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      <ul className="shortcuts-list">
        {SHORTCUTS.map((item) => (
          <li key={item.action}>
            <span className="shortcuts-keys">
              {item.keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </span>
            <span>{item.action}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
