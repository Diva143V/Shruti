import type { Book, BookConnection } from "@book-tale/shared";

const entries: readonly [string, string, string, string, string][] = [
  ["pride-and-prejudice", "Pride and Prejudice", "Jane Austen", "Novels", "First impressions and social expectations can obscure a person's character."],
  ["on-liberty", "On Liberty", "John Stuart Mill", "Philosophy", "Individual freedom should be limited only to prevent harm to others."],
  ["frankenstein", "Frankenstein", "Mary Shelley", "Novels", "Creating life brings responsibilities that ambition alone cannot fulfill."],
  ["meditations", "Meditations", "Marcus Aurelius", "Philosophy", "We can direct our judgments and actions even when external events are beyond our control."],
  ["jane-eyre", "Jane Eyre", "Charlotte Brontë", "Novels", "Love and belonging must be weighed against independence and self-respect."],
  ["walden", "Walden", "Henry David Thoreau", "Personal essays", "Deliberate, simpler living can free attention for what makes life meaningful."],
  ["the-time-machine", "The Time Machine", "H. G. Wells", "Novels", "Technological progress does not guarantee social or moral progress."],
  ["little-women", "Little Women", "Louisa May Alcott", "Novels", "Personal ambition and responsibility to family can pull a meaningful life in different directions."],
  ["the-republic", "The Republic", "Plato", "Philosophy", "A just society depends on what justice means for an individual."],
  ["dracula", "Dracula", "Bram Stoker", "Novels", "Cooperation and shared knowledge can confront threats that isolated individuals cannot."],
  ["the-great-gatsby", "The Great Gatsby", "F. Scott Fitzgerald", "Novels", "The pursuit of status and an idealized past can distort the possibility of happiness."],
  ["a-room-of-ones-own", "A Room of One’s Own", "Virginia Woolf", "Personal essays", "Material independence and private space shape who has the opportunity to create."],
];

const connectionMap: Record<string, BookConnection[]> = {
  "pride-and-prejudice": [
    { bookId: "little-women", theme: "Expectation vs. personal path" },
    { bookId: "jane-eyre", theme: "Self-respect and love" },
  ],
  "on-liberty": [
    { bookId: "the-republic", theme: "Freedom vs. civic order" },
    { bookId: "a-room-of-ones-own", theme: "Autonomy and opportunity" },
  ],
  "frankenstein": [
    { bookId: "the-time-machine", theme: "Progress without foresight" },
    { bookId: "dracula", theme: "Isolation vs. responsibility" },
  ],
  "meditations": [
    { bookId: "walden", theme: "Intentional living" },
    { bookId: "the-republic", theme: "Ordering the self" },
  ],
  "jane-eyre": [
    { bookId: "a-room-of-ones-own", theme: "Independence to thrive" },
    { bookId: "pride-and-prejudice", theme: "Judgment and dignity" },
  ],
  "walden": [
    { bookId: "meditations", theme: "Attention and restraint" },
    { bookId: "on-liberty", theme: "Living outside convention" },
  ],
  "the-time-machine": [
    { bookId: "frankenstein", theme: "Costs of human ambition" },
    { bookId: "the-republic", theme: "How societies drift" },
  ],
  "little-women": [
    { bookId: "pride-and-prejudice", theme: "Duty and ambition" },
    { bookId: "a-room-of-ones-own", theme: "Creative freedom" },
  ],
  "the-republic": [
    { bookId: "on-liberty", theme: "Who sets the rules" },
    { bookId: "meditations", theme: "Justice inside and out" },
  ],
  "dracula": [
    { bookId: "frankenstein", theme: "Fear of the unknown" },
    { bookId: "the-time-machine", theme: "Fragile modern certainty" },
  ],
  "the-great-gatsby": [
    { bookId: "pride-and-prejudice", theme: "Status and illusion" },
    { bookId: "walden", theme: "What makes life enough" },
  ],
  "a-room-of-ones-own": [
    { bookId: "jane-eyre", theme: "Material independence" },
    { bookId: "on-liberty", theme: "Freedom to speak" },
  ],
};

export const books: Book[] = entries.map(([id, title, author, genre, thesis], coverIndex) => ({
  id,
  title,
  author,
  genre,
  thesis,
  coverIndex,
  source: "sample",
  reference:
    "An introductory discussion prompt based on the book's themes. Upload a PDF to debate with passages from your edition.",
  connections: connectionMap[id] ?? [],
}));
