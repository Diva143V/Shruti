import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useVoiceSettingsStore } from "../stores/useVoiceSettingsStore";

export function PronunciationGlossaryEditor() {
  const glossary = useVoiceSettingsStore((state) => state.glossary);
  const upsertEntry = useVoiceSettingsStore((state) => state.upsertGlossaryEntry);
  const removeEntry = useVoiceSettingsStore((state) => state.removeGlossaryEntry);

  const [term, setTerm] = useState("");
  const [phonetic, setPhonetic] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!term.trim() || !phonetic.trim()) return;
    upsertEntry({ term, phonetic, caseSensitive });
    setTerm("");
    setPhonetic("");
    setCaseSensitive(false);
  };

  return (
    <section className="glossary-editor" aria-labelledby="glossary-editor-heading">
      <h3 id="glossary-editor-heading">Pronunciation Glossary</h3>
      <p className="glossary-editor-copy">
        Override how TTS pronounces Sanskrit terms, character names, or technical words without
        changing displayed text.
      </p>
      <form className="glossary-editor-form" onSubmit={handleSubmit}>
        <label>
          <span className="visually-hidden">Term</span>
          <input
            type="text"
            placeholder="Term (e.g. Arjuna)"
            value={term}
            maxLength={80}
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
        <label>
          <span className="visually-hidden">Phonetic hint</span>
          <input
            type="text"
            placeholder="Pronounced as (e.g. Ur-joo-na)"
            value={phonetic}
            maxLength={120}
            onChange={(e) => setPhonetic(e.target.value)}
          />
        </label>
        <label className="glossary-case-toggle">
          <input
            type="checkbox"
            checked={caseSensitive}
            onChange={(e) => setCaseSensitive(e.target.checked)}
          />
          <span>Case-sensitive</span>
        </label>
        <button
          type="submit"
          className="outline"
          disabled={
            !term.trim() ||
            !phonetic.trim() ||
            (glossary.length >= 100 &&
              !glossary.some((entry) => entry.term.toLowerCase() === term.trim().toLowerCase()))
          }
        >
          <Plus size={14} aria-hidden="true" />
          Add
        </button>
      </form>
      {glossary.length === 0 ? (
        <p className="glossary-empty">
          Built-in scholarly Indic hints are active. Add custom overrides above.
        </p>
      ) : (
        <ul className="glossary-list">
          {glossary.map((entry) => (
            <li key={entry.term}>
              <span>
                <strong>{entry.term}</strong> → <em>{entry.phonetic}</em>
                {entry.caseSensitive && <small> (case-sensitive)</small>}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${entry.term}`}
                onClick={() => removeEntry(entry.term)}
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
