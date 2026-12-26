import { useState, type FormEvent } from "react";
import { FolderInput, Loader2 } from "lucide-react";
import { RESEARCH_UPLOAD_SECTION, UPLOAD_SECTION_NAME_LIMIT, type Book } from "@book-tale/shared";

export function UploadSectionForm({
  book,
  sections,
  onSave,
  onCancel,
}: {
  book: Book;
  sections: string[];
  onSave: (section: string | null) => Promise<void>;
  onCancel: () => void;
}) {
  const [destination, setDestination] = useState(book.uploadSection ? "existing" : "new");
  const choices = sections.some((section) => section === RESEARCH_UPLOAD_SECTION)
    ? sections
    : [...sections, RESEARCH_UPLOAD_SECTION];
  const [existing, setExisting] = useState(
    choices.find((section) => section.toLowerCase() === book.uploadSection?.toLowerCase()) ?? choices[0],
  );
  const [newSection, setNewSection] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    const normalized = newSection.normalize("NFKC").trim().replace(/\s+/g, " ");
    const existingMatch = choices.find((section) => section.toLowerCase() === normalized.toLowerCase());
    const section = destination === "unfiled" ? null : destination === "existing" ? existing : existingMatch ?? normalized;
    if (section === "") {
      setError("Enter a name for your new section.");
      return;
    }
    setSaving(true);
    try {
      await onSave(section);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the section. Try again.");
      setSaving(false);
    }
  }

  return (
    <form className="upload-section-form" aria-labelledby="upload-section-title" onSubmit={submit}>
      <div className="upload-section-heading">
        <FolderInput size={19} aria-hidden="true" />
        <div>
          <h2 id="upload-section-title">Organize this PDF</h2>
          <p>{book.title}</p>
        </div>
      </div>
      <div className="upload-section-fields">
        <label>
          <span>Destination</span>
          <select autoFocus value={destination} disabled={saving} onChange={(event) => setDestination(event.target.value)}>
            <option value="new">Create a new section</option>
            <option value="existing">Choose an existing section</option>
            <option value="unfiled">Keep in Unfiled</option>
          </select>
        </label>
        {destination === "new" && (
          <label>
            <span>Section name</span>
            <input
              value={newSection}
              onChange={(event) => setNewSection(event.target.value)}
              placeholder="e.g. Course notes"
              maxLength={UPLOAD_SECTION_NAME_LIMIT}
              disabled={saving}
              required
            />
          </label>
        )}
        {destination === "existing" && (
          <label>
            <span>Section</span>
            <select value={existing} disabled={saving} onChange={(event) => setExisting(event.target.value)}>
              {choices.map((section) => (
                <option key={section} value={section}>{section}</option>
              ))}
            </select>
          </label>
        )}
        <div className="upload-section-actions">
          <button type="submit" className="primary btn-sm" disabled={saving}>
            {saving && <Loader2 size={15} className="spin" aria-hidden="true" />}
            {saving ? "Saving…" : "Save section"}
          </button>
          <button type="button" className="outline btn-sm" disabled={saving} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
      {error && <p className="upload-section-error" role="alert">{error}</p>}
    </form>
  );
}
