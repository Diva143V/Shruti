import type { Book, VoiceLanguageCode } from "@book-tale/shared";

export type ViewMode = "original" | "side-by-side" | "translated";

export interface ReaderSection {
  id: string;
  label: string;
  eyebrow: string;
  body: string;
  notes?: string[];
  refs?: Array<{ label: string; url: string; detail?: string }>;
}

export const FALLBACK_LANGUAGES: Array<{ code: VoiceLanguageCode; label: string }> = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi" },
  { code: "bn-IN", label: "Bengali" },
  { code: "gu-IN", label: "Gujarati" },
  { code: "kn-IN", label: "Kannada" },
  { code: "ml-IN", label: "Malayalam" },
  { code: "mr-IN", label: "Marathi" },
  { code: "od-IN", label: "Odia" },
  { code: "pa-IN", label: "Punjabi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
];

export const QUICK_PROMPTS = [
  "Simple Hinglish",
  "Explain for a student",
  "Add Pro emotion tags",
];

export function buildCuratedSections(book: Book): ReaderSection[] {
  const sections: ReaderSection[] = [
    {
      id: "thesis",
      label: "Core thesis",
      eyebrow:
        book.collection === "sacred"
          ? "Central teaching"
          : book.genre === "Novels"
            ? "Theme to explore"
            : "Core thesis",
      body: book.thesis,
      notes: book.keyterms?.length ? [`Key terms: ${book.keyterms.join(", ")}`] : undefined,
    },
  ];

  const evidenceById = new Map((book.evidence ?? []).map((item) => [item.id, item]));
  const usedEvidence = new Set<string>();

  for (const [idx, claim] of (book.claims ?? []).entries()) {
    const linked = claim.evidenceIds
      .map((id) => {
        usedEvidence.add(id);
        return evidenceById.get(id);
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const bodyParts = [claim.statement];
    for (const ev of linked) {
      bodyParts.push(`${ev.section}: ${ev.paraphrase}`);
    }
    if (claim.counterPrompt) {
      bodyParts.push(`Question to wrestle with: ${claim.counterPrompt}`);
    }

    const notes = linked
      .map((ev) => (ev.limitNote ? `${ev.section}: ${ev.limitNote}` : null))
      .filter((note): note is string => Boolean(note));

    const refs = linked
      .filter((ev) => ev.url && ev.url.startsWith("https://visvarupa.pages.dev/"))
      .map((ev) => ({ label: ev.section, url: ev.url!, detail: ev.paraphrase }));

    sections.push({
      id: claim.id || `claim-${idx + 1}`,
      label: `Claim ${idx + 1}`,
      eyebrow: `Key argument ${idx + 1}`,
      body: bodyParts.join("\n\n"),
      notes: notes.length ? notes : undefined,
      refs: refs.length ? refs : undefined,
    });
  }

  for (const ev of book.evidence ?? []) {
    if (usedEvidence.has(ev.id)) continue;
    sections.push({
      id: ev.id,
      label: ev.section,
      eyebrow: "Source reference",
      body: ev.paraphrase,
      notes: ev.limitNote ? [ev.limitNote] : undefined,
      refs:
        ev.url && ev.url.startsWith("https://visvarupa.pages.dev/")
          ? [{ label: ev.section, url: ev.url, detail: ev.paraphrase }]
          : undefined,
    });
  }

  return sections;
}
