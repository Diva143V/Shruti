import { z } from "zod";

export interface GlossaryEntry {
  /** Term or phrase to match in source prose (plain text, not regex). */
  term: string;
  /** Phonetic replacement sent only to TTS (never mutates displayed text). */
  replacement: string;
  /** Optional BCP-47 language codes where this entry applies. Defaults to all matching scopes. */
  languages?: readonly string[];
  /** Match case-sensitively when true (default: false). */
  caseSensitive?: boolean;
}

/**
 * Built-in scholarly phonetic hints for Sanskrit/Indic IAST transliterations
 * and commonly mispronounced philosophical terms when spoken by en-IN TTS.
 * Native Devanagari/Indic scripts are intentionally left untouched so Bulbul
 * reads them natively.
 */
export const BUILTIN_SCHOLARLY_GLOSSARY: readonly GlossaryEntry[] = [
  // Sacred texts & traditions
  { term: "Viśvarūpa", replacement: "Vishwaroopa", languages: ["en-IN"] },
  { term: "Vishvarupa", replacement: "Vishwaroopa", languages: ["en-IN"] },
  { term: "Ṛgveda", replacement: "Rigveda", languages: ["en-IN"] },
  { term: "Mahābhārata", replacement: "Mahabharata", languages: ["en-IN"] },
  { term: "Rāmāyaṇa", replacement: "Ramayana", languages: ["en-IN"] },
  { term: "Bhagavad Gītā", replacement: "Bhagavad Geeta", languages: ["en-IN"] },
  { term: "Bhagavad Gita", replacement: "Bhagavad Geeta", languages: ["en-IN"] },
  { term: "Aṣṭāvakra Gītā", replacement: "Ashtavakra Geeta", languages: ["en-IN"] },
  { term: "Upaniṣads", replacement: "Upanishads", languages: ["en-IN"] },
  { term: "Upaniṣad", replacement: "Upanishad", languages: ["en-IN"] },
  { term: "Devī Māhātmya", replacement: "Devee Mahatmya", languages: ["en-IN"] },
  { term: "Yoga Sūtras", replacement: "Yoga Sootras", languages: ["en-IN"] },
  { term: "Yoga Sūtra", replacement: "Yoga Sootra", languages: ["en-IN"] },
  { term: "Sūtras", replacement: "Sootras", languages: ["en-IN"] },
  { term: "Sūtra", replacement: "Sootra", languages: ["en-IN"] },
  { term: "Vedānta", replacement: "Vedaanta", languages: ["en-IN"] },
  { term: "Mīmāṃsā", replacement: "Meemaamsaa", languages: ["en-IN"] },
  { term: "Vaiśeṣika", replacement: "Vaisheshika", languages: ["en-IN"] },
  { term: "Sāṃkhya", replacement: "Saankhya", languages: ["en-IN"] },
  { term: "Nyāya", replacement: "Nyaaya", languages: ["en-IN"] },
  { term: "Cārvāka", replacement: "Chaarvaaka", languages: ["en-IN"] },
  { term: "Pratyabhijñā", replacement: "Pratyabhijnyaa", languages: ["en-IN"] },
  { term: "Śaivism", replacement: "Shaivism", languages: ["en-IN"] },
  // Philosophers, deities & epic figures
  { term: "Patañjali", replacement: "Patanjali", languages: ["en-IN"] },
  { term: "Śaṅkara", replacement: "Shankara", languages: ["en-IN"] },
  { term: "Rāmānuja", replacement: "Raamaanuja", languages: ["en-IN"] },
  { term: "Kṛṣṇa", replacement: "Krishna", languages: ["en-IN"] },
  { term: "Draupadī", replacement: "Draupadee", languages: ["en-IN"] },
  { term: "Yudhiṣṭhira", replacement: "Yudhishthira", languages: ["en-IN"] },
  { term: "Bhīṣma", replacement: "Bheeshma", languages: ["en-IN"] },
  { term: "Mahiṣāsura", replacement: "Mahishasura", languages: ["en-IN"] },
  { term: "Durgā", replacement: "Durgaa", languages: ["en-IN"] },
  { term: "Devī", replacement: "Devee", languages: ["en-IN"] },
  { term: "Śiva", replacement: "Shiva", languages: ["en-IN"] },
  { term: "Śakti", replacement: "Shakti", languages: ["en-IN"] },
  // Core philosophical concepts
  { term: "Ātman", replacement: "Aatman", languages: ["en-IN"] },
  { term: "Mokṣa", replacement: "Moksha", languages: ["en-IN"] },
  { term: "Ahiṃsā", replacement: "Ahimsaa", languages: ["en-IN"] },
  { term: "Satyāgraha", replacement: "Satyaagraha", languages: ["en-IN"] },
  { term: "Prāṇāyāma", replacement: "Praanaayaama", languages: ["en-IN"] },
  { term: "Dhyāna", replacement: "Dhyaana", languages: ["en-IN"] },
  { term: "Samādhi", replacement: "Samaadhi", languages: ["en-IN"] },
  { term: "Mahāvākya", replacement: "Mahaavaakya", languages: ["en-IN"] },
  { term: "Māyā", replacement: "Maayaa", languages: ["en-IN"] },
  { term: "Guṇas", replacement: "Gunas", languages: ["en-IN"] },
  { term: "Guṇa", replacement: "Guna", languages: ["en-IN"] },
  { term: "Ānanda", replacement: "Aananda", languages: ["en-IN"] },
  { term: "Niṣkāma", replacement: "Nishkaama", languages: ["en-IN"] },
  { term: "Nīti", replacement: "Neeti", languages: ["en-IN"] },
  { term: "Jñāna", replacement: "Jnyaana", languages: ["en-IN"] },
  { term: "Śruti", replacement: "Shruti", languages: ["en-IN"] },
  { term: "Smṛti", replacement: "Smriti", languages: ["en-IN"] },
];

export interface ApplyGlossaryOptions {
  languageCode?: string;
  customEntries?: readonly GlossaryEntry[];
  includeBuiltins?: boolean;
}

export const MAX_CUSTOM_GLOSSARY_ENTRIES = 100;
export const MAX_GLOSSARY_TERM_LENGTH = 80;
export const MAX_GLOSSARY_REPLACEMENT_LENGTH = 120;

export const customGlossaryEntrySchema = z.object({
  term: z.string().trim().min(1).max(MAX_GLOSSARY_TERM_LENGTH),
  replacement: z.string().trim().min(1).max(MAX_GLOSSARY_REPLACEMENT_LENGTH),
  caseSensitive: z.boolean().optional(),
});

export const customGlossarySchema = z
  .array(customGlossaryEntrySchema)
  .max(MAX_CUSTOM_GLOSSARY_ENTRIES);

const MAX_TERM_LENGTH = MAX_GLOSSARY_TERM_LENGTH;
const MAX_REPLACEMENT_LENGTH = MAX_GLOSSARY_REPLACEMENT_LENGTH;
const MAX_CUSTOM_ENTRIES = MAX_CUSTOM_GLOSSARY_ENTRIES;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesLanguage(entry: GlossaryEntry, languageCode: string | undefined): boolean {
  if (!entry.languages || entry.languages.length === 0) return true;
  if (!languageCode) return false;
  const normalized = languageCode.toLowerCase();
  return entry.languages.some((lang) => lang.toLowerCase() === normalized);
}

function sanitizeCustomEntries(entries: readonly GlossaryEntry[] | undefined): GlossaryEntry[] {
  if (!entries?.length) return [];
  const valid: GlossaryEntry[] = [];
  for (const entry of entries) {
    if (valid.length >= MAX_CUSTOM_ENTRIES) break;
    const term = entry.term.trim();
    const replacement = entry.replacement.trim();
    if (!term || !replacement) continue;
    if (term.length > MAX_TERM_LENGTH || replacement.length > MAX_REPLACEMENT_LENGTH) continue;
    valid.push({
      term,
      replacement,
      ...(entry.languages ? { languages: entry.languages } : {}),
      ...(entry.caseSensitive ? { caseSensitive: true } : {}),
    });
  }
  return valid;
}

/**
 * Rewrites scholarly/Indic transliterated terms and user custom pronunciations
 * in a single non-cascading pass right before TTS synthesis.
 * Displayed text is never modified.
 */
export function applyPronunciationGlossary(
  text: string,
  options: ApplyGlossaryOptions = {}
): string {
  if (!text) return text;

  const languageCode = options.languageCode ?? "en-IN";
  const includeBuiltins = options.includeBuiltins ?? true;
  const normalizedText = text.normalize("NFC");

  // Track case-insensitive and case-sensitive entries separately so e.g.
  // custom { term: "ASAP", caseSensitive: true } and { term: "asap" } never collide.
  const caseInsensitiveMap = new Map<string, GlossaryEntry>();
  const caseSensitiveMap = new Map<string, GlossaryEntry>();
  if (includeBuiltins) {
    for (const entry of BUILTIN_SCHOLARLY_GLOSSARY) {
      if (matchesLanguage(entry, languageCode)) {
        const term = entry.term.normalize("NFC");
        caseInsensitiveMap.set(term.toLowerCase(), { ...entry, term });
      }
    }
  }
  for (const entry of sanitizeCustomEntries(options.customEntries)) {
    if (matchesLanguage(entry, languageCode)) {
      const term = entry.term.normalize("NFC");
      if (entry.caseSensitive) {
        caseSensitiveMap.set(term, { ...entry, term });
      } else {
        caseInsensitiveMap.set(term.toLowerCase(), { ...entry, term });
      }
    }
  }

  const ordered = [...caseSensitiveMap.values(), ...caseInsensitiveMap.values()].sort(
    (a, b) => b.term.length - a.term.length
  );
  if (ordered.length === 0) return normalizedText;

  // Unicode-aware word boundaries including combining marks (\p{M}) prevent
  // mangling substrings or splitting NFD-attached diacritics.
  const alternation = ordered.map((entry) => escapeRegex(entry.term)).join("|");
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}\\p{M}])(?:${alternation})(?![\\p{L}\\p{N}\\p{M}])`,
    "giu"
  );

  return normalizedText.replace(pattern, (match) => {
    const exact = caseSensitiveMap.get(match);
    if (exact) return exact.replacement;
    const fallback = caseInsensitiveMap.get(match.toLowerCase());
    return fallback ? fallback.replacement : match;
  });
}
