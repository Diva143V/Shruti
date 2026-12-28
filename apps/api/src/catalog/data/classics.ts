import type { Book, BookClaim, BookConnection, BookEvidenceRecord } from "@book-tale/shared";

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
    { bookId: "normal-people", theme: "Class shaping misunderstanding" },
  ],
  "on-liberty": [
    { bookId: "the-republic", theme: "Freedom vs. civic order" },
    { bookId: "project-hail-mary", theme: "Autonomy vs. collective survival" },
  ],
  "frankenstein": [
    { bookId: "the-time-machine", theme: "Progress without foresight" },
    { bookId: "project-hail-mary", theme: "Science and moral responsibility" },
  ],
  "meditations": [
    { bookId: "walden", theme: "Intentional living" },
    { bookId: "the-republic", theme: "Ordering the self" },
  ],
  "jane-eyre": [
    { bookId: "a-room-of-ones-own", theme: "Independence to thrive" },
    { bookId: "dating-dr-dil", theme: "Love on your own terms" },
  ],
  "walden": [
    { bookId: "meditations", theme: "Attention and restraint" },
    { bookId: "dark-matter", theme: "Contentment vs. chasing more" },
  ],
  "the-time-machine": [
    { bookId: "frankenstein", theme: "Costs of human ambition" },
    { bookId: "dark-matter", theme: "Technology reshaping longing" },
  ],
  "little-women": [
    { bookId: "pride-and-prejudice", theme: "Duty and ambition" },
    { bookId: "a-room-of-ones-own", theme: "Creative freedom" },
  ],
  "the-republic": [
    { bookId: "on-liberty", theme: "Who sets the rules" },
    { bookId: "midnight-at-malabar-house", theme: "Institutions and fair justice" },
  ],
  "dracula": [
    { bookId: "frankenstein", theme: "Fear of the unknown" },
    { bookId: "the-time-machine", theme: "Fragile modern certainty" },
  ],
  "the-great-gatsby": [
    { bookId: "yellowface", theme: "Reinvention built on illusion" },
    { bookId: "the-god-of-the-woods", theme: "Wealth shielding wrongdoing" },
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
  "meditations": {
    edition: "Public domain philosophical notebook (composed c. 170–180 CE) — paraphrase card pending verified page alignment",
    cardVersion: "v1-day4",
    keyterms: [
      "Marcus Aurelius",
      "Meditations",
      "Stoicism",
      "dichotomy of control",
      "hegemonikon",
      "logos",
      "sympatheia",
      "eudaimonia",
    ],
    starterPrompts: [
      "If Marcus tells himself to accept hardship calmly, doesn't that risk normalizing avoidable injustice?",
      "Is separating your judgment from external events realistic during acute grief or crisis?",
      "Does a Roman emperor advising restraint carry different weight than someone without power?",
    ],
    evidence: [
      {
        id: "med-control",
        section: "Book II & Book IV (ruling center / judgment)",
        paraphrase:
          "Marcus repeatedly reminds himself that external events and other people's choices cannot compel his own moral judgment; what truly disturbs him is the interpretation he adds to events.",
        limitNote:
          "Because Meditations is a private notebook never prepared for publication, its aphorisms emphasize personal discipline rather than systematic theory and can sound austere during overwhelming trauma or grief.",
      },
      {
        id: "med-duty",
        section: "Book II & Book VI (social nature & common good)",
        paraphrase:
          "He insists that humans are built for cooperation rather than isolated self-protection, arguing that what harms the hive also harms the bee.",
        limitNote:
          "Writing as an emperor bound by imperial duty, he rarely questions the underlying social or political hierarchy—creating tension between inner serenity and confronting systemic injustice.",
      },
      {
        id: "med-impermanence",
        section: "Book IV & Book VII (transience & attention)",
        paraphrase:
          "Reflecting on how quickly fame, anger, and empires pass helps dissolve petty status anxiety and focuses attention on acting justly in the present moment.",
        limitNote:
          "Critics note that dwelling on impermanence can feel freeing when dealing with ego, yet dangerously numbing if used to wave away urgent harms that demand resistance.",
      },
    ],
    claims: [
      {
        id: "med-c1",
        statement:
          "You cannot govern external events, but you retain decisive authority over your judgments and ethical response.",
        evidenceIds: ["med-control"],
        counterPrompt:
          "Where is the line between healthy emotional steadiness and pretending pain isn't real?",
      },
      {
        id: "med-c2",
        statement:
          "Personal virtue is inseparable from serving the common good rather than retreating into private comfort.",
        evidenceIds: ["med-duty"],
        counterPrompt:
          "Can Stoic acceptance ever hold up when duty demands challenging an unjust system?",
      },
      {
        id: "med-c3",
        statement:
          "Remembering transience frees attention from status anxiety and redirects it toward present action.",
        evidenceIds: ["med-impermanence"],
        counterPrompt:
          "When does reminding yourself that everything passes help you act, and when does it make you passive?",
      },
    ],
  },
  "the-republic": {
    edition: "Public domain Socratic dialogue (c. 375 BCE) — paraphrase card pending verified page alignment",
    cardVersion: "v1-day4",
    keyterms: [
      "Plato",
      "The Republic",
      "philosopher-king",
      "kallipolis",
      "noble lie",
      "Thrasymachus",
      "allegory of the cave",
      "guardians",
    ],
    starterPrompts: [
      "Why trust philosopher-kings with unchecked authority instead of letting citizens hold leaders accountable?",
      "Does Plato's censorship of poets protect civic virtue or crush the dissent Mill defends in On Liberty?",
      "Is Thrasymachus right in practice that 'justice is the advantage of the stronger'?",
    ],
    evidence: [
      {
        id: "rep-thrasymachus",
        section: "Book I (justice vs. power)",
        paraphrase:
          "Thrasymachus argues that laws simply serve the advantage of the stronger, prompting Socrates to defend justice as a craft aimed at the wellbeing of the governed rather than the ruler's gain.",
        limitNote:
          "Socrates refutes Thrasymachus early, yet his own interlocutors acknowledge in Book II that people still doubt whether justice pays off without social reward or reputation.",
      },
      {
        id: "rep-soul-city",
        section: "Book II, Book IV & Book VII (city-soul analogy & kallipolis)",
        paraphrase:
          "Plato examines justice in a constructed city—later named kallipolis in Book VII—as a larger mirror of the soul, arguing that both flourish when reason guides spirit and appetite rather than each part grasping another's role.",
        limitNote:
          "The Socratic dialogue form leaves open how literally Plato expects this rigid class hierarchy to be implemented as a real constitution.",
      },
      {
        id: "rep-guardians",
        section: "Books II–III & V–VI (guardian education, noble lie & philosopher-kings)",
        paraphrase:
          "To prevent rulers from governing for profit or popularity, the guardians' education and stories are censored (Books II–III), private wealth is withheld, a 'noble lie' sustains civic unity (Book III), and philosopher-kings rule from knowledge of the good (Books V–VI).",
        limitNote:
          "The reliance on censored stories, a founding myth, and rule by an unaccountable elite stands in sharp tension with Mill's case for open dissent in On Liberty.",
      },
    ],
    claims: [
      {
        id: "rep-c1",
        statement:
          "Justice cannot be reduced to the power of the strongest; genuine governance serves the wellbeing of the whole community.",
        evidenceIds: ["rep-thrasymachus"],
        counterPrompt:
          "If unjust people routinely win status and wealth, what concrete reason keeps ordinary citizens just?",
      },
      {
        id: "rep-c2",
        statement:
          "A just society requires the same internal harmony as a just person, with reason guiding ambition and desire.",
        evidenceIds: ["rep-soul-city"],
        counterPrompt:
          "Who decides what counts as 'reason' without locking citizens into fixed roles?",
      },
      {
        id: "rep-c3",
        statement:
          "Good governance depends more on the wisdom and character of rulers than on popular consent.",
        evidenceIds: ["rep-guardians"],
        counterPrompt:
          "Does Plato's censored guardian state protect truth, or trade away the liberty needed to correct leaders when they are wrong?",
      },
    ],
  },
};

export const classicBooks: Book[] = entries.map(([id, title, author, genre, thesis], coverIndex) => {
  const pilot = pilotCards[id];
  return {
    id,
    title,
    author,
    genre,
    thesis,
    coverIndex,
    coverUrl: `/covers/${id}.webp`,
    source: "sample",
    collection: "classics",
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

