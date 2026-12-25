import type {
  Book,
  BookClaim,
  BookConnection,
  BookEvidenceRecord,
} from "@book-tale/shared";

const entries: readonly [string, string, string, string, string][] = [
  ["pride-and-prejudice", "Pride and Prejudice", "Jane Austen", "Novels", "Social expectations and hasty first impressions routinely distort how accurately we judge another person's character."],
  ["on-liberty", "On Liberty", "John Stuart Mill", "Philosophy", "Individual freedom should be limited only to prevent harm to others."],
  ["frankenstein", "Frankenstein", "Mary Shelley", "Novels", "Scientific ambition creates moral obligations toward what it produces that curiosity alone cannot excuse."],
  ["meditations", "Meditations", "Marcus Aurelius", "Philosophy", "We can direct our judgments and actions even when external events are beyond our control."],
  ["jane-eyre", "Jane Eyre", "Charlotte Brontë", "Novels", "Love and belonging must be weighed against independence and self-respect."],
  ["walden", "Walden", "Henry David Thoreau", "Personal essays", "Simplifying material life deliberately frees more attention for what matters than pursuing comfort and social status."],
  ["the-time-machine", "The Time Machine", "H. G. Wells", "Novels", "Technological progress does not guarantee social or moral progress."],
  ["little-women", "Little Women", "Louisa May Alcott", "Novels", "Personal ambition and responsibility to family can pull a meaningful life in different directions."],
  ["the-republic", "The Republic", "Plato", "Philosophy", "A society cannot be genuinely just unless the same order of reason and restraint governs the individual."],
  ["dracula", "Dracula", "Bram Stoker", "Novels", "Cooperation and shared knowledge can confront threats that isolated individuals cannot."],
  ["the-great-gatsby", "The Great Gatsby", "F. Scott Fitzgerald", "Novels", "The pursuit of status and an idealized past can distort the possibility of happiness."],
  ["a-room-of-ones-own", "A Room of One’s Own", "Virginia Woolf", "Personal essays", "Creative talent cannot reliably flourish without material independence and a private space of one's own."],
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

interface PilotCardMetadata {
  edition: string;
  cardVersion: string;
  keyterms: string[];
  starterPrompts: string[];
  claims: BookClaim[];
  evidence: BookEvidenceRecord[];
}

const pilotCards: Partial<Record<string, PilotCardMetadata>> = {
  "on-liberty": {
    edition: "Public domain essay (1859) — paraphrase card pending verified page alignment",
    cardVersion: "v1-day1",
    keyterms: [
      "John Stuart Mill",
      "harm principle",
      "tyranny of the majority",
      "self-regarding",
      "other-regarding",
      "paternalism",
      "individuality",
    ],
    starterPrompts: [
      "Is the harm principle too weak when misinformation spreads online at scale?",
      "If mandatory seatbelts protect people from themselves, doesn't that break Mill's rule?",
      "Where does social pressure end and legitimate accountability begin?",
    ],
    evidence: [
      {
        id: "ol-harm",
        section: "Chapter I (Introductory)",
        paraphrase:
          "Mill argues that the sole legitimate reason society may exercise power over a competent adult against their will is to prevent harm to others, rejecting coercion solely for the person's own good.",
        limitNote:
          "Mill restricts this principle to mature, competent adults in capable societies—excluding children, people temporarily unable to judge their own interests, and (in a controversial passage) what he calls 'backward states of society'.",
      },
      {
        id: "ol-majority",
        section: "Chapter I (Introductory)",
        paraphrase:
          "He warns that social stigma and conformity—the tyranny of the majority—can constrain thought and conduct more pervasively than formal laws.",
        limitNote:
          "He still accepts persuasion, criticism, and warning as legitimate social responses to foolish behavior.",
      },
      {
        id: "ol-speech",
        section: "Chapter II (Of the Liberty of Thought and Discussion) & Chapter III (incitement limit)",
        paraphrase:
          "In Chapter II, Mill argues that suppressing a dissenting opinion harms everyone: if it is true we lose the truth, and if it is false or partial we lose the sharper understanding forged by defending the truth against challenge.",
        limitNote:
          "In Chapter III (the corn-dealer example), he distinguishes open discussion from incitement delivered in circumstances that make immediate harmful action likely.",
      },
      {
        id: "ol-individuality",
        section: "Chapter III (Of Individuality) & Chapter IV (duties to others)",
        paraphrase:
          "In Chapter III, Mill argues that diverse experiments in living allow individuals and societies to discover better ways of thriving instead of copying custom blindly.",
        limitNote:
          "In Chapter IV, he clarifies that when conduct violates definite duties owed to others—such as caring for dependents—it crosses into society's jurisdiction.",
      },
    ],
    claims: [
      {
        id: "ol-c1",
        statement:
          "Power over a competent adult is justified only to prevent harm to others, not to protect them from their own bad choices.",
        evidenceIds: ["ol-harm"],
        counterPrompt:
          "What should society do when a private choice predicts heavy public costs later?",
      },
      {
        id: "ol-c2",
        statement:
          "Informal social conformity can threaten liberty as deeply as legal prohibition.",
        evidenceIds: ["ol-majority"],
        counterPrompt:
          "When does calling out harmful norms count as accountability rather than tyranny?",
      },
      {
        id: "ol-c3",
        statement:
          "Silencing unpopular or false views weakens public judgment because even true beliefs grow stale without challenge.",
        evidenceIds: ["ol-speech"],
        counterPrompt:
          "Does that logic still hold when algorithmic feeds amplify falsehoods faster than debate can answer them?",
      },
      {
        id: "ol-c4",
        statement:
          "Room for eccentric experiments in living benefits society as a whole, provided definite duties to others are honored.",
        evidenceIds: ["ol-individuality"],
        counterPrompt:
          "Where would you draw the boundary between an experiment in living and neglecting a duty to others?",
      },
    ],
  },
};

export const books: Book[] = entries.map(([id, title, author, genre, thesis], coverIndex) => {
  const pilot = pilotCards[id];
  return {
    id,
    title,
    author,
    genre,
    thesis,
    coverIndex,
    source: "sample",
    reference: pilot
      ? `Reviewed pilot book card (${pilot.cardVersion}) with claims and section-level paraphrases. Upload a PDF to debate with edition-specific passages.`
      : "An introductory discussion prompt based on the book's themes. Upload a PDF to debate with passages from your edition.",
    connections: connectionMap[id] ?? [],
    ...(pilot
      ? {
          edition: pilot.edition,
          cardVersion: pilot.cardVersion,
          keyterms: pilot.keyterms,
          starterPrompts: pilot.starterPrompts,
          claims: pilot.claims,
          evidence: pilot.evidence,
          templateSource: "curated" as const,
        }
      : {}),
  };
});
