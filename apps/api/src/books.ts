import type { Book } from "@book-tale/shared";
const entries = [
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
  ["a-room-of-ones-own", "A Room of One’s Own", "Virginia Woolf", "Personal essays", "Material independence and private space shape who has the opportunity to create."]
];
export const books: Book[] = entries.map(([id, title, author, genre, thesis], coverIndex) => ({
  id, title, author, genre, thesis, coverIndex, source: "sample",
  reference: "An introductory discussion prompt based on the book's themes. Upload a PDF to debate with passages from your edition."
}));

