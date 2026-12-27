type EditionSource = { label: string; url: string };

const gutenberg = (id: number, label = "Project Gutenberg"): EditionSource => ({
  label,
  url: `https://www.gutenberg.org/ebooks/${id}`,
});

export const editionSources: Record<string, EditionSource> = {
  "pride-and-prejudice": gutenberg(1342),
  "on-liberty": gutenberg(34901),
  frankenstein: gutenberg(84),
  meditations: gutenberg(2680, "Project Gutenberg · Meric Casaubon translation"),
  "jane-eyre": gutenberg(1260),
  walden: gutenberg(205),
  "the-time-machine": gutenberg(35),
  "little-women": gutenberg(514),
  "the-republic": gutenberg(1497, "Project Gutenberg · Benjamin Jowett translation"),
  dracula: gutenberg(345),
  "the-great-gatsby": gutenberg(64317),
  "a-room-of-ones-own": {
    label: "Harcourt, 1929 · Wikisource",
    url: "https://en.wikisource.org/wiki/A_Room_of_One%27s_Own_(Harcourt_1929)",
  },
};

// chapters → pages → reading paragraphs
export type ReadingEdition = { chapters: string[][][] };

/** The speech route accepts at most 2,000 UTF-16 code units per request. */
export function splitNarration(text: string): string[] {
  const limit = 1900;
  const sections: string[] = [];
  let remaining = text.trim();
  while (remaining.length > limit) {
    const prefix = remaining.slice(0, limit);
    const sentenceBreak = prefix.search(/[.!?]["”’]?\s+[^.!?]*$/);
    const wordBreak = Math.max(prefix.lastIndexOf(" "), prefix.lastIndexOf("\n"));
    const end = sentenceBreak > limit / 2
      ? prefix.indexOf(" ", sentenceBreak) > 0
        ? prefix.indexOf(" ", sentenceBreak)
        : wordBreak
      : wordBreak;
    const sliceAt = end > 0 ? end : limit - Number(/[\uD800-\uDBFF]/.test(prefix.at(-1) ?? ""));
    sections.push(remaining.slice(0, sliceAt).trim());
    remaining = remaining.slice(sliceAt).trimStart();
  }
  if (remaining) sections.push(remaining);
  return sections;
}
