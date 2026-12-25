import type {
  Book,
  BookClaim,
  BookConnection,
  BookEvidenceRecord,
  VisvarupaCorpus,
} from "@book-tale/shared";
import { BOOK_AUDIO_PROFILES } from "./bookAudioProfiles.js";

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

interface ModernBookEntry {
  id: string;
  title: string;
  author: string;
  year: number;
  genre: string;
  thesis: string;
  starterPrompts: string[];
  connections: BookConnection[];
}

// Original discussion metadata only — no copyrighted book text or excerpts are bundled.
const modernEntries: readonly ModernBookEntry[] = [
  {
    id: "the-silent-patient",
    title: "The Silent Patient",
    author: "Alex Michaelides",
    year: 2019,
    genre: "Thriller & Suspense",
    thesis: "When trauma distorts how people see reality, empathy can blind even trained professionals.",
    starterPrompts: [
      "Can a therapist remain truly objective once they feel personally invested in a patient's story?",
      "Where is the line between compassion for someone's past and excusing present harm?",
      "Does silence ever tell a more honest story than a practiced explanation?",
    ],
    connections: [
      { bookId: "frankenstein", theme: "Obsession clouding judgment" },
      { bookId: "none-of-this-is-true", theme: "Unreliable narratives and perception" },
    ],
  },
  {
    id: "none-of-this-is-true",
    title: "None of This Is True",
    author: "Lisa Jewell",
    year: 2023,
    genre: "Thriller & Suspense",
    thesis: "Turning real human suffering into true-crime entertainment blurs the line between curiosity and exploitation.",
    starterPrompts: [
      "Do audiences share moral responsibility when they consume true-crime stories about living people?",
      "When does storytelling cross from documenting truth into reshaping someone's life for drama?",
      "Why do people trust polished public personas even when small inconsistencies keep surfacing?",
    ],
    connections: [
      { bookId: "the-silent-patient", theme: "Who controls the narrative" },
      { bookId: "yellowface", theme: "Profit from someone else's story" },
    ],
  },
  {
    id: "the-god-of-the-woods",
    title: "The God of the Woods",
    author: "Liz Moore",
    year: 2024,
    genre: "Thriller & Suspense",
    thesis: "Wealth and institutional reputation quietly decide whose tragedies receive scrutiny and whose get buried.",
    starterPrompts: [
      "Should institutions ever be trusted to investigate failures that threaten their own reputation?",
      "How does social class change whose testimony gets believed right away?",
      "Is protecting a family's name ever worth withholding uncomfortable truths?",
    ],
    connections: [
      { bookId: "the-great-gatsby", theme: "Wealth shielding wrongdoing" },
      { bookId: "midnight-at-malabar-house", theme: "Power and who gets justice" },
    ],
  },
  {
    id: "project-hail-mary",
    title: "Project Hail Mary",
    author: "Andy Weir",
    year: 2021,
    genre: "Action & Sci-Fi",
    thesis: "Collective survival can justify extraordinary risk and sacrifice, even when an individual did not volunteer for it.",
    starterPrompts: [
      "Can global survival morally justify overriding one person's consent and autonomy?",
      "Should scientific problem-solving prioritize speed and bold gambles over caution?",
      "What builds deeper trust during a crisis: shared interest or genuine friendship?",
    ],
    connections: [
      { bookId: "frankenstein", theme: "Science and moral responsibility" },
      { bookId: "on-liberty", theme: "Individual autonomy vs. collective need" },
    ],
  },
  {
    id: "dark-matter",
    title: "Dark Matter",
    author: "Blake Crouch",
    year: 2016,
    genre: "Action & Sci-Fi",
    thesis: "Chasing an idealized alternate life we never lived can erase the value of the real commitments we made.",
    starterPrompts: [
      "If you could meet a version of yourself who chose differently, would that bring peace or regret?",
      "Are we defined more by the choices we make or by the memories we accumulate afterward?",
      "Does believing in infinite possibilities make daily commitments feel lighter or heavier?",
    ],
    connections: [
      { bookId: "the-time-machine", theme: "Technology reshaping human longing" },
      { bookId: "walden", theme: "Contentment vs. chasing more" },
    ],
  },
  {
    id: "this-is-how-you-lose-the-time-war",
    title: "This Is How You Lose the Time War",
    author: "Amal El-Mohtar & Max Gladstone",
    year: 2019,
    genre: "Action & Sci-Fi",
    thesis: "Inside a system built on perpetual conflict, choosing personal loyalty over the mission is the most radical act.",
    starterPrompts: [
      "When does loyalty to a person become more ethical than loyalty to a cause?",
      "Can opposing systems ever recognize common humanity without losing their identity?",
      "Why do words, letters, and art matter so much inside a world optimized purely for winning?",
    ],
    connections: [
      { bookId: "the-republic", theme: "Order vs. individual devotion" },
      { bookId: "normal-people", theme: "Vulnerability across divides" },
    ],
  },
  {
    id: "normal-people",
    title: "Normal People",
    author: "Sally Rooney",
    year: 2018,
    genre: "Romance",
    thesis: "Class expectations and fear of vulnerability can pull two people apart even when they deeply understand each other.",
    starterPrompts: [
      "How much of a modern relationship is shaped by the social circles around it?",
      "Is withholding your feelings to avoid rejection kindness or self-protection?",
      "Can two people truly grow together if they hold unequal social or financial confidence?",
    ],
    connections: [
      { bookId: "pride-and-prejudice", theme: "Class shaping misunderstanding" },
      { bookId: "the-loneliness-of-sonia-and-sunny", theme: "Intimacy under social pressure" },
    ],
  },
  {
    id: "the-loneliness-of-sonia-and-sunny",
    title: "The Loneliness of Sonia and Sunny",
    author: "Kiran Desai",
    year: 2025,
    genre: "Romance",
    thesis: "Modern migration and ambition make lasting intimacy harder to sustain across shifting homes and identities.",
    starterPrompts: [
      "Does building a global career inevitably ask people to loosen their ties to home?",
      "How do family histories quietly shape what younger generations expect from love?",
      "Is loneliness today driven more by physical distance or by feeling unseen between worlds?",
    ],
    connections: [
      { bookId: "normal-people", theme: "Distance and unspoken feeling" },
      { bookId: "a-room-of-ones-own", theme: "Independence and belonging" },
    ],
  },
  {
    id: "dating-dr-dil",
    title: "Dating Dr. Dil",
    author: "Nisha Sharma",
    year: 2022,
    genre: "Romance",
    thesis: "Balancing family expectations with romantic autonomy forces constant negotiation between duty and desire.",
    starterPrompts: [
      "When family advice comes from genuine love, how should someone push back without causing guilt?",
      "Is skepticism about romance actually emotional caution disguised as practicality?",
      "Can modern matchmaking honor community values while preserving personal freedom?",
    ],
    connections: [
      { bookId: "pride-and-prejudice", theme: "Family pressure and courtship" },
      { bookId: "jane-eyre", theme: "Choosing love on your own terms" },
    ],
  },
  {
    id: "yellowface",
    title: "Yellowface",
    author: "R. F. Kuang",
    year: 2023,
    genre: "Mystery & Satire",
    thesis: "Ambition paired with cultural gatekeeping lets people rationalize theft while framing themselves as the victim.",
    starterPrompts: [
      "Who has the ethical right to tell a story that belongs to someone else's lived experience?",
      "Does publishing reward originality and honesty, or mostly marketable narratives?",
      "At what point does envy stop being a private feeling and turn into self-deception?",
    ],
    connections: [
      { bookId: "the-great-gatsby", theme: "Reinvention built on illusion" },
      { bookId: "none-of-this-is-true", theme: "Exploiting others' stories" },
    ],
  },
  {
    id: "midnight-at-malabar-house",
    title: "Midnight at Malabar House",
    author: "Vaseem Khan",
    year: 2020,
    genre: "Mystery & Satire",
    thesis: "Rebuilding justice after historical upheaval forces institutions to confront the biases they inherited.",
    starterPrompts: [
      "Can a newly independent institution deliver fair justice while staffed by old hierarchies?",
      "How does being the first outsider in a room change how someone investigates the truth?",
      "When public calm conflicts with uncovering an inconvenient crime, which comes first?",
    ],
    connections: [
      { bookId: "the-republic", theme: "Institutions and fair justice" },
      { bookId: "club-you-to-death", theme: "Class and mystery investigation" },
    ],
  },
  {
    id: "club-you-to-death",
    title: "Club You to Death",
    author: "Anuja Chauhan",
    year: 2021,
    genre: "Mystery & Satire",
    thesis: "Elite social spaces hide self-interest behind politeness, making honest accountability harder to reach.",
    starterPrompts: [
      "Do exclusive clubs and social circles protect community, or mainly shield insiders from scrutiny?",
      "Why do people often laugh off status games even while actively playing them?",
      "Does satire reveal social hypocrisy better than a serious argument can?",
    ],
    connections: [
      { bookId: "pride-and-prejudice", theme: "Witty critique of status" },
      { bookId: "the-god-of-the-woods", theme: "Privilege hiding behind manners" },
    ],
  },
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

interface SacredBookEntry {
  id: string;
  title: string;
  author: string;
  mcpCorpus: VisvarupaCorpus;
  edition: string;
  verseCountLabel: string;
  thesis: string;
  keyterms: string[];
  starterPrompts: string[];
  connections: BookConnection[];
  claims: BookClaim[];
  evidence: BookEvidenceRecord[];
}

// Paraphrases, verified loci, and canonical Viśvarūpa URLs only — zero non-redistributable Sanskrit bundled.
const sacredEntries: readonly SacredBookEntry[] = [
  {
    id: "mahabharata",
    title: "Mahābhārata",
    author: "Vyāsa",
    mcpCorpus: "mbh",
    edition: "Viśvarūpa · CC BY 4.0 · BORI Critical Edition loci (no full Sanskrit redistributed)",
    verseCountLabel: "73,816 verses",
    thesis: "When survival, loyalty, and fairness collide, clinging to a rigid moral rule can cause deeper harm than bending it.",
    keyterms: [
      "Mahabharata",
      "Mahābhārata",
      "dharma",
      "Yudhishthira",
      "Bhishma",
      "Krishna",
      "Kurukshetra",
      "karma",
      "apad-dharma",
    ],
    starterPrompts: [
      "When following a strict rule costs innocent lives, is bending dharma wisdom or moral failure?",
      "Who bears greater responsibility at Kurukṣetra: the ruler who fights or the elder who stays silent?",
      "Can an epic framed as a family war genuinely offer fair moral guidance for modern civic conflict?",
    ],
    connections: [
      { bookId: "bhagavad-gita", theme: "Duty at the heart of crisis" },
      { bookId: "the-republic", theme: "Justice, war, and civic order" },
      { bookId: "on-liberty", theme: "Conscience vs. rigid rule-following" },
    ],
    evidence: [
      {
        id: "mbh-frame",
        section: "Ādiparvan 1.1.209 (mbh:1.1.209)",
        url: "https://visvarupa.pages.dev/explore/mahabharata/read/1.1?v=mbh:1.1.209",
        paraphrase:
          "Ugraśravas frames the Mahābhārata as a vast moral inquiry woven from conflicting duties, histories, and human dilemmas rather than a single simplistic fable.",
        limitNote:
          "Cited by BORI Critical Edition locus only; electronic Sanskrit text is not redistributable.",
      },
      {
        id: "mbh-yaksha",
        section: "Araṇyakaparvan 3.297.60 (mbh:3.297.60)",
        url: "https://visvarupa.pages.dev/explore/mahabharata/read/3.297?v=mbh:3.297.60",
        paraphrase:
          "In the Yakṣa Praśna episode, Yudhiṣṭhira faces searching questions about what sustains life, wisdom, and dharma when family survival hangs in the balance.",
        limitNote:
          "Paraphrase anchored to the BORI Critical Edition episode locus; full Sanskrit is excluded.",
      },
      {
        id: "mbh-gita",
        section: "Bhīṣmaparvan 6.24.47 (mbh:6.24.47)",
        url: "https://visvarupa.pages.dev/explore/mahabharata/read/6.24?v=mbh:6.24.47",
        paraphrase:
          "Parallel to Bhagavad Gītā 2.47, Kṛṣṇa urges Arjuna to act without clinging to fruits or retreating into inaction inside an inescapable conflict.",
        limitNote:
          "Ganguli's public-domain English is section-aligned rather than strictly verse-aligned; Sanskrit is not redistributed.",
      },
      {
        id: "mbh-shanti",
        section: "Śāntiparvan 12.110.10 (mbh:12.110.10)",
        url: "https://visvarupa.pages.dev/explore/mahabharata/read/12.110?v=mbh:12.110.10",
        paraphrase:
          "After the war, Bhīṣma counsels Yudhiṣṭhira that discerning dharma requires contextual judgment rather than mechanical obedience to one rule in every circumstance.",
        limitNote:
          "Contextual ethics raises hard questions about who gets to claim an exception to protect the vulnerable.",
      },
    ],
    claims: [
      {
        id: "mbh-c1",
        statement:
          "Real moral choices happen where competing duties clash, not where right and wrong are effortlessly labeled.",
        evidenceIds: ["mbh-frame", "mbh-yaksha"],
        counterPrompt:
          "Does acknowledging moral complexity help us judge better, or risk excusing opportunism?",
      },
      {
        id: "mbh-c2",
        statement:
          "Right action requires discerning context rather than blindly enforcing a rule regardless of harm.",
        evidenceIds: ["mbh-shanti"],
        counterPrompt:
          "If leaders can invoke context to bend rules, what prevents the powerful from rewriting morality for themselves?",
      },
      {
        id: "mbh-c3",
        statement:
          "Refusing to act inside a moral crisis is itself a choice with real consequences for others.",
        evidenceIds: ["mbh-gita"],
        counterPrompt:
          "When every available action causes harm, is reluctant participation still more defensible than abstaining?",
      },
    ],
  },
  {
    id: "ramayana",
    title: "Vālmīki Rāmāyaṇa",
    author: "Vālmīki",
    mcpCorpus: "ram",
    edition: "Viśvarūpa · CC BY 4.0 · Southern vulgate loci (no full Sanskrit redistributed)",
    verseCountLabel: "42,222 verses",
    thesis: "Keeping strict vows to uphold public trust demands sacrifices that can wound the very people a ruler loves most.",
    keyterms: [
      "Ramayana",
      "Rāmāyaṇa",
      "Valmiki",
      "Rama",
      "Sita",
      "Dasharatha",
      "dharma",
      "Ayodhya",
      "exile",
    ],
    starterPrompts: [
      "Was honoring Daśaratha's vow noble integrity, or cruelty disguised as filial duty?",
      "Should a ruler's public reputation ever outweigh fairness toward their own family?",
      "Where does unwavering loyalty become blind obedience in the Rāmāyaṇa?",
    ],
    connections: [
      { bookId: "mahabharata", theme: "Vows, exile, and competing duties" },
      { bookId: "meditations", theme: "Self-restraint in public office" },
      { bookId: "little-women", theme: "Personal longing vs. family duty" },
    ],
    evidence: [
      {
        id: "ram-opening",
        section: "Bālakāṇḍa 1.1.1 (vr:1.1.1)",
        url: "https://visvarupa.pages.dev/explore/ramayana/read/1.1?v=vr:1.1.1",
        paraphrase:
          "Vālmīki opens by asking Nārada whether an exemplary, dharma-bound human being exists in the world, framing the epic as a portrait of ethical ideals under pressure.",
        limitNote:
          "Cited by IIT Kanpur Heritage locus only; full Sanskrit text is not redistributable.",
      },
      {
        id: "ram-exile",
        section: "Ayodhyākāṇḍa 2.19.16 (vr:2.19.16)",
        url: "https://visvarupa.pages.dev/explore/ramayana/read/2.19?v=vr:2.19.16",
        paraphrase:
          "When called to honor his father's promise by accepting exile instead of the throne, Rāma treats his vow as binding even at severe personal cost.",
        limitNote:
          "Critics debate whether rigid vow-keeping protects civic trust or rewards manipulative promises.",
      },
      {
        id: "ram-dasharatha",
        section: "Ayodhyākāṇḍa 2.64.53 (vr:2.64.53)",
        url: "https://visvarupa.pages.dev/explore/ramayana/read/2.64?v=vr:2.64.53",
        paraphrase:
          "Daśaratha recalls the earlier tragedy of accidentally killing a young ascetic, framing his present grief as the unfolding consequence of past error.",
        limitNote:
          "Dutt's public-domain English is section-aligned rather than strictly verse-aligned.",
      },
      {
        id: "ram-aranya",
        section: "Araṇyakāṇḍa 3.49.1 (vr:3.49.1)",
        url: "https://visvarupa.pages.dev/explore/ramayana/read/3.49?v=vr:3.49.1",
        paraphrase:
          "Deep in the forest exile, personal duty collides with violent deception, forcing characters to balance protection, honor, and compassion.",
        limitNote:
          "Cited by locus and paraphrase only; no non-redistributable Sanskrit included.",
      },
    ],
    claims: [
      {
        id: "ram-c1",
        statement:
          "A ruler's trustworthiness depends on keeping costly vows even when breaking them would be personally convenient.",
        evidenceIds: ["ram-opening", "ram-exile"],
        counterPrompt:
          "What if the vow itself was unjust or extracted through coercion?",
      },
      {
        id: "ram-c2",
        statement:
          "Unintended past actions carry lasting moral ripples that later intentions alone cannot erase.",
        evidenceIds: ["ram-dasharatha"],
        counterPrompt:
          "Is holding someone bound to lifelong remorse proportionate when a harm was accidental?",
      },
      {
        id: "ram-c3",
        statement:
          "Public virtue tested in exile reveals character more clearly than praise received in power.",
        evidenceIds: ["ram-aranya"],
        counterPrompt:
          "Does glorifying self-sacrifice risk normalizing unfair burdens placed on partners and families?",
      },
    ],
  },
  {
    id: "vedas",
    title: "Vedic Saṃhitās",
    author: "Vedic Ṛṣis (Ṛg, Atharva, Yajur)",
    mcpCorpus: "veda",
    edition: "Viśvarūpa · CC BY 4.0 · Ṛg, Atharva & Yajur Saṃhitā loci",
    verseCountLabel: "18,366 verses",
    thesis: "Humans flourish when social life aligns with a larger cosmic order (ṛta), even while remaining humble about what cannot be known.",
    keyterms: [
      "Vedas",
      "Rigveda",
      "Ṛgveda",
      "rta",
      "ṛta",
      "Agni",
      "Nasadiya",
      "Sat",
      "yajna",
    ],
    starterPrompts: [
      "Does calling truth 'one, spoken of in many ways' invite pluralism or erase meaningful disagreement?",
      "If even the creation hymn doubts whether the highest observer knows the origin, should certainty ever guide dogma?",
      "Can shared rituals build civic cohesion today without enforcing blind tradition?",
    ],
    connections: [
      { bookId: "upanishads", theme: "From cosmic hymn to inner inquiry" },
      { bookId: "walden", theme: "Attunement with natural order" },
      { bookId: "on-liberty", theme: "Humility and pluralism about truth" },
    ],
    evidence: [
      {
        id: "veda-agni",
        section: "Ṛgveda 1.1.1 (rv:1.1.1)",
        url: "https://visvarupa.pages.dev/explore/vedas/read/1.1?v=rv:1.1.1",
        paraphrase:
          "The opening hymn invokes Agni, the sacrificial fire, as mediator between human effort and cosmic order, rooting community life in reciprocal obligation.",
        limitNote:
          "Vedic ritual language blends poetic metaphor and liturgy; modern readings vary widely.",
      },
      {
        id: "veda-birds",
        section: "Ṛgveda 1.164.20 (rv:1.164.20)",
        url: "https://visvarupa.pages.dev/explore/vedas/read/1.164?v=rv:1.164.20",
        paraphrase:
          "Two birds perched on the same tree—one tasting the fruit, the other quietly watching—image the tension between engaged desire and detached awareness.",
        limitNote:
          "This riddle hymn resists a single literal interpretation and is re-read later in the Upaniṣads.",
      },
      {
        id: "veda-ekam",
        section: "Ṛgveda 1.164.46 (rv:1.164.46)",
        url: "https://visvarupa.pages.dev/explore/vedas/read/1.164?v=rv:1.164.46",
        paraphrase:
          "Declaring that sages name one underlying reality in many ways, the hymn offers an early poetic plea against assuming one vocabulary monopolizes truth.",
        limitNote:
          "Pluralism of names does not automatically resolve conflicting ethical claims made under those names.",
      },
      {
        id: "veda-nasadiya",
        section: "Ṛgveda 10.129.1 (rv:10.129.1)",
        url: "https://visvarupa.pages.dev/explore/vedas/read/10.129?v=rv:10.129.1",
        paraphrase:
          "The Nāsadīya Sūkta begins before being and non-being, placing radical wonder and epistemic humility at the heart of cosmology.",
        limitNote:
          "Because the hymn raises questions rather than dogmatic answers, readers debate how skeptical it is meant to be.",
      },
    ],
    claims: [
      {
        id: "veda-c1",
        statement:
          "Multiple traditions and vocabularies can gesture toward the same underlying reality.",
        evidenceIds: ["veda-ekam"],
        counterPrompt:
          "Where does generous pluralism blur into pretending contradictory claims say the same thing?",
      },
      {
        id: "veda-c2",
        statement:
          "Intellectual humility before cosmic origins is wiser than pretending to hold final certainty.",
        evidenceIds: ["veda-nasadiya"],
        counterPrompt:
          "If ultimate origins stay uncertain, what keeps moral commitments grounded in action?",
      },
      {
        id: "veda-c3",
        statement:
          "Reciprocity with nature and community anchors a sustainable human life.",
        evidenceIds: ["veda-agni", "veda-birds"],
        counterPrompt:
          "Can ritualized reciprocity survive in a secular, industrialized economy?",
      },
    ],
  },
  {
    id: "upanishads",
    title: "The Principal Upaniṣads",
    author: "Upaniṣadic Sages",
    mcpCorpus: "upan",
    edition: "Viśvarūpa · CC BY 4.0 · Thirteen Principal Upaniṣads loci",
    verseCountLabel: "1,706 verses",
    thesis: "If one shared awareness underlies every living being, then exploiting another person is ultimately harming oneself.",
    keyterms: [
      "Upanishads",
      "Upaniṣads",
      "Atman",
      "Brahman",
      "Katha",
      "Chandogya",
      "Isha",
      "Mundaka",
      "Brihadaranyaka",
    ],
    starterPrompts: [
      "If the deepest self cannot be slain, does that console grief—or dangerously downplay real suffering?",
      "Does believing all beings share one reality motivate social equality or encourage detaching from politics?",
      "Why do the Upaniṣads favor teacher-student questioning over fixed doctrines?",
    ],
    connections: [
      { bookId: "vedas", theme: "Deepening poetic riddles into self-inquiry" },
      { bookId: "ashtavakra-gita", theme: "Radical non-duality of awareness" },
      { bookId: "bhagavad-gita", theme: "Action anchored in the imperishable self" },
    ],
    evidence: [
      {
        id: "up-isha",
        section: "Īśā Upaniṣad 1 (up:isha.1)",
        url: "https://visvarupa.pages.dev/explore/upanishads/read/isha?v=up:isha.1",
        paraphrase:
          "Urging readers to enjoy the world without grasping what belongs to others, the opening verse ties inner freedom directly to non-covetousness.",
        limitNote:
          "Applying non-grasping at scale collides with modern incentives built around ownership and growth.",
      },
      {
        id: "up-katha",
        section: "Kaṭha Upaniṣad 1.2.19 (up:katha.1.2.19)",
        url: "https://visvarupa.pages.dev/explore/upanishads/read/katha.1.2?v=up:katha.1.2.19",
        paraphrase:
          "Speaking to young Naciketas, Yama states that whoever imagines the innermost self either slays or is slain misunderstands its enduring nature.",
        limitNote:
          "Echoed in Bhagavad Gītā 2.19; readers caution against ever using this verse to excuse physical violence.",
      },
      {
        id: "up-chandogya",
        section: "Chāndogya Upaniṣad 6.8.7 (up:chandogya.6.8.7)",
        url: "https://visvarupa.pages.dev/explore/upanishads/read/chandogya.6.8?v=up:chandogya.6.8.7",
        paraphrase:
          "Through vivid everyday analogies, Uddālaka Āruṇi guides Śvetaketu toward the quiet realization that the subtle essence pervading existence is his own true self.",
        limitNote:
          "Dialogical teaching leaves room for gradual insight rather than instant proof.",
      },
      {
        id: "up-brihad",
        section: "Bṛhadāraṇyaka Upaniṣad 1.4.10 (up:brihadaranyaka.1.4.10)",
        url: "https://visvarupa.pages.dev/explore/upanishads/read/brihadaranyaka.1.4?v=up:brihadaranyaka.1.4.10",
        paraphrase:
          "Realizing Brahman directly turns the self from an anxious outsider competing for status into an expression of the whole.",
        limitNote:
          "Critics ask how inner unity translates into concrete protections against inequality.",
      },
    ],
    claims: [
      {
        id: "up-c1",
        statement:
          "Non-covetous enjoyment dissolves the anxiety of hoarding without rejecting life in the world.",
        evidenceIds: ["up-isha"],
        counterPrompt:
          "How can someone practice non-grasping responsibly in a world that expects financial planning?",
      },
      {
        id: "up-c2",
        statement:
          "Recognizing shared reality beneath individual identity undermines ego and status anxiety.",
        evidenceIds: ["up-chandogya", "up-brihad"],
        counterPrompt:
          "If everyone shares one essence, why do real differences of power and vulnerability still demand attention?",
      },
      {
        id: "up-c3",
        statement:
          "Inner awareness outlasts changing circumstances, offering steadiness in the face of loss.",
        evidenceIds: ["up-katha"],
        counterPrompt:
          "When does contemplating an imperishable self comfort us, and when does it minimize concrete harm?",
      },
    ],
  },
  {
    id: "bhagavad-gita",
    title: "Bhagavad Gītā",
    author: "Vyāsa",
    mcpCorpus: "gita",
    edition: "Viśvarūpa · CC BY 4.0 · 701 verses with public-domain Swarupananda & Ganguli links",
    verseCountLabel: "701 verses",
    thesis: "Acting wholeheartedly without clinging to outcomes frees people to do what is right rather than chasing praise or fearing failure.",
    keyterms: [
      "Bhagavad Gita",
      "Bhagavad Gītā",
      "karma",
      "nishkama karma",
      "niṣkāma karma",
      "dharma",
      "Arjuna",
      "Krishna",
      "sanga",
      "akarma",
    ],
    starterPrompts: [
      "Can people genuinely stay motivated and accountable if they give up attachment to results?",
      "If Arjuna is urged to fulfill his warrior duty, does the Gītā reinforce rigid social roles or challenge them?",
      "Where is the honest line between steady detachment and suppressing legitimate grief or doubt?",
    ],
    connections: [
      { bookId: "mahabharata", theme: "Embedded in Kurukṣetra's moral dilemma" },
      { bookId: "meditations", theme: "Focusing on effort over external outcomes" },
      { bookId: "yoga-sutras", theme: "Steadying the mind for clear action" },
    ],
    evidence: [
      {
        id: "gita-247",
        section: "Chapter 2, verse 47 (bg:2.47)",
        url: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.47",
        paraphrase:
          "Kṛṣṇa tells Arjuna that his authority covers the action itself, never guaranteed fruits or results—warning equally against craving outcomes and slipping into passive inaction.",
        limitNote:
          "Critics ask how anyone evaluates whether an action was actually good without weighing foreseeable results.",
      },
      {
        id: "gita-219",
        section: "Chapter 2, verse 19 (bg:2.19)",
        url: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.19",
        paraphrase:
          "Echoing the Kaṭha Upaniṣad, Kṛṣṇa challenges the assumption that the deepest conscious self can kill or be killed.",
        limitNote:
          "Commentators strongly caution against treating metaphysical framing as indifference to human suffering.",
      },
      {
        id: "gita-319",
        section: "Chapter 3, verse 19 (bg:3.19)",
        url: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/3?v=bg:3.19",
        paraphrase:
          "Work remains necessary; the discipline lies in performing one's task steadily without selfish clinging rather than abandoning responsibility.",
        limitNote:
          "Defining what counts as one's 'required action' becomes complex outside traditional role hierarchies.",
      },
      {
        id: "gita-1866",
        section: "Chapter 18, verse 66 (bg:18.66)",
        url: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/18?v=bg:18.66",
        paraphrase:
          "Concluding the dialogue, Kṛṣṇa shifts from duty and technique to trust and surrender beyond rigid rule anxiety.",
        limitNote:
          "Diverse traditions read surrender very differently—as devotional trust, ego-release, or ethical openness.",
      },
    ],
    claims: [
      {
        id: "gita-c1",
        statement:
          "Detaching ego from guaranteed outcomes reduces paralysis without permitting laziness or apathy.",
        evidenceIds: ["gita-247", "gita-319"],
        counterPrompt:
          "In medicine, policy, or engineering, isn't tracking outcomes essential to responsible action?",
      },
      {
        id: "gita-c2",
        statement:
          "Action guided by clarity outlasts action driven by fear of failure or hunger for applause.",
        evidenceIds: ["gita-219", "gita-319"],
        counterPrompt:
          "How do you tell the difference between healthy clarity and rationalizing a harmful duty?",
      },
      {
        id: "gita-c3",
        statement:
          "When competing duties exhaust calculation, humility and trust replace anxious perfectionism.",
        evidenceIds: ["gita-1866"],
        counterPrompt:
          "Does surrendering anxious control deepen courage, or risk handing over moral judgment?",
      },
    ],
  },
  {
    id: "devi-mahatmya",
    title: "Devī Māhātmya",
    author: "Mārkaṇḍeya Purāṇa",
    mcpCorpus: "devi",
    edition: "Viśvarūpa · CC BY 4.0 · Mārkaṇḍeya Purāṇa ch. 81–93 loci",
    verseCountLabel: "588 verses",
    thesis: "When entrenched corruption overwhelms ordinary institutions, restorative power must be unified, intelligent, and willing to confront force fiercely.",
    keyterms: [
      "Devi Mahatmya",
      "Devī Māhātmya",
      "Shakti",
      "Śakti",
      "Durga",
      "Mahishasura",
      "Maya",
      "Māyā",
      "buddhi",
    ],
    starterPrompts: [
      "When polite compromise fails against systemic harm, does justice demand fierce confrontation?",
      "What does it say about shared power that the goddess emerges from every deity's combined strength?",
      "Can seeing the same intelligence inside every being coexist with battling destructive forces?",
    ],
    connections: [
      { bookId: "kashmiri-shaivism", theme: "Dynamic conscious power (Śakti)" },
      { bookId: "mahabharata", theme: "Force vs. restraint during crisis" },
      { bookId: "dracula", theme: "Collective strength meeting an overwhelming threat" },
    ],
    evidence: [
      {
        id: "devi-11",
        section: "Chapter 1, verse 1 (dm:1.1)",
        url: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/1?v=dm:1.1",
        paraphrase:
          "Mārkaṇḍeya frames the narrative around how worldly illusion and attachment bind even the wise until awakened by living power.",
        limitNote:
          "Purāṇic allegory mixes mythic combat with philosophical reflection on illusion and clarity.",
      },
      {
        id: "devi-29",
        section: "Chapter 2, verse 9 (dm:2.9)",
        url: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/2?v=dm:2.9",
        paraphrase:
          "Faced with Mahiṣāsura's unstoppable overthrow of cosmic order, the collective radiance of the gods unites into a single fierce form.",
        limitNote:
          "Mythic victory over absolute evil is far cleaner than real-world conflicts where both sides claim righteousness.",
      },
      {
        id: "devi-514",
        section: "Chapter 5, verse 14 (dm:5.14)",
        url: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/5?v=dm:5.14",
        paraphrase:
          "The gods praise the goddess as the intelligence (buddhi) dwelling within every living creature rather than an external sovereign ruling from afar.",
        limitNote:
          "Invoking immanent intelligence raises tension when opposing groups each claim clearer judgment.",
      },
      {
        id: "devi-113",
        section: "Chapter 11, verse 3 (dm:11.3)",
        url: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/11?v=dm:11.3",
        paraphrase:
          "The closing hymn honors the goddess as the sustaining foundation of the earth and waters—linking fierce defense directly to nurturing continuity.",
        limitNote:
          "Fierce protection and care coexist symbolically; balancing them in practice stays hard.",
      },
    ],
    claims: [
      {
        id: "devi-c1",
        statement:
          "Overwhelming crises require pooling fragmented strengths into unified, decisive action.",
        evidenceIds: ["devi-29"],
        counterPrompt:
          "Who keeps unified emergency power accountable once the crisis ends?",
      },
      {
        id: "devi-c2",
        statement:
          "True power is inseparable from discerning intelligence and nurturing care, not blind dominance.",
        evidenceIds: ["devi-514", "devi-113"],
        counterPrompt:
          "How do communities prevent protective anger from hardening into permanent hostility?",
      },
      {
        id: "devi-c3",
        statement:
          "Even disciplined minds remain vulnerable to illusion when attachment narrows perception.",
        evidenceIds: ["devi-11"],
        counterPrompt:
          "What concrete habit helps spot self-deception before it justifies harming others?",
      },
    ],
  },
  {
    id: "kashmiri-shaivism",
    title: "Kashmir Śaivism (Trika)",
    author: "Vasugupta, Kṣemarāja & Trika Masters",
    mcpCorpus: "trika",
    edition: "Viśvarūpa · CC BY 4.0 · Śiva Sūtras, Pratyabhijñāhṛdayam & Spanda Kārikā loci",
    verseCountLabel: "322 verses",
    thesis: "The everyday world is not a trap to flee, but the creative self-expression of free consciousness waiting to be recognized.",
    keyterms: [
      "Kashmir Shaivism",
      "Trika",
      "Shiva Sutras",
      "Pratyabhijnahridayam",
      "caitanya",
      "citi",
      "spanda",
      "bondage",
      "awareness",
    ],
    starterPrompts: [
      "If lived experience is an expression of consciousness rather than illusion, why do pain and cruelty feel so destructive?",
      "What does it mean that rigid conceptual knowledge can itself become a form of bondage?",
      "Does affirming the world as real inspire deeper social engagement than renouncing it?",
    ],
    connections: [
      { bookId: "devi-mahatmya", theme: "World as dynamic conscious energy" },
      { bookId: "ashtavakra-gita", theme: "Immediate recognition vs. gradual withdrawal" },
      { bookId: "upanishads", theme: "Consciousness as foundational reality" },
    ],
    evidence: [
      {
        id: "trika-ss11",
        section: "Śiva Sūtras 1.1 (ks:ss.1.1)",
        url: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/ss.1?v=ks:ss.1.1",
        paraphrase:
          "The opening aphorism identifies consciousness itself as the true self—framing identity around living awareness rather than fixed labels or possessions.",
        limitNote:
          "Aphoristic sūtras assume rich commentary; concise formulas invite oversimplification.",
      },
      {
        id: "trika-ss12",
        section: "Śiva Sūtras 1.2 (ks:ss.1.2)",
        url: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/ss.1?v=ks:ss.1.2",
        paraphrase:
          "Contracted, fragmentary knowledge is called bondage—pointing to how rigid mental categories trap attention inside a smaller story than reality.",
        limitNote:
          "This critiques dogmatic rigidity rather than endorsing anti-intellectualism or ignoring facts.",
      },
      {
        id: "trika-ph1",
        section: "Pratyabhijñāhṛdayam 1 (ks:ph.1)",
        url: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/ph?v=ks:ph.1",
        paraphrase:
          "Kṣemarāja opens by declaring that free, autonomous consciousness is the creative cause of the unfolding universe rather than a passive bystander.",
        limitNote:
          "If consciousness freely expresses everything, critics press how Trika accounts for involuntary trauma.",
      },
      {
        id: "trika-sk11",
        section: "Spanda Kārikā 1.1 (ks:sk.1.1)",
        url: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/sk.1?v=ks:sk.1.1",
        paraphrase:
          "Reality pulses with dynamic vibration (spanda), bridging stillness and everyday sensory movement instead of treating action as contamination.",
        limitNote:
          "Poetic metaphysics offers an orientation to experience, not an empirical substitute for science.",
      },
    ],
    claims: [
      {
        id: "trika-c1",
        statement:
          "Awakening means recognizing living consciousness inside ordinary life, not escaping the world.",
        evidenceIds: ["trika-ss11", "trika-ph1"],
        counterPrompt:
          "Does calling the world an expression of consciousness sharpen empathy for suffering or soften urgency to fix it?",
      },
      {
        id: "trika-c2",
        statement:
          "Rigid mental habits and cramped categories bind us more tightly than external limits.",
        evidenceIds: ["trika-ss12"],
        counterPrompt:
          "How do you loosen rigid beliefs while keeping clear standards for truth and harm?",
      },
      {
        id: "trika-c3",
        statement:
          "Stillness and dynamic movement belong together rather than opposing one another.",
        evidenceIds: ["trika-sk11"],
        counterPrompt:
          "Can busy modern life cultivate receptive stillness without retreating from responsibilities?",
      },
    ],
  },
  {
    id: "ashtavakra-gita",
    title: "Aṣṭāvakra Gītā",
    author: "Aṣṭāvakra & King Janaka",
    mcpCorpus: "ashta",
    edition: "Viśvarūpa · CC BY 4.0 · 298 verses (20 chapters)",
    verseCountLabel: "298 verses",
    thesis: "Freedom is not a distant prize earned through endless striving—treating yourself as bound is precisely what keeps you trapped.",
    keyterms: [
      "Ashtavakra Gita",
      "Aṣṭāvakra Gītā",
      "Janaka",
      "mukti",
      "liberation",
      "bondage",
      "non-duality",
      "detachment",
    ],
    starterPrompts: [
      "If telling yourself you are bound creates bondage, what about people facing real poverty or oppression?",
      "If inner freedom is already complete right now, why work hard to improve yourself or society?",
      "Why does Aṣṭāvakra sound so much more radical and impatient with gradual discipline than the Yoga Sūtras?",
    ],
    connections: [
      { bookId: "upanishads", theme: "Direct inquiry into the witness self" },
      { bookId: "yoga-sutras", theme: "Instant recognition vs. gradual practice" },
      { bookId: "kashmiri-shaivism", theme: "Freedom of consciousness here and now" },
    ],
    evidence: [
      {
        id: "ag-11",
        section: "Chapter 1, verse 1 (ag:1.1)",
        url: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/1?v=ag:1.1",
        paraphrase:
          "King Janaka opens with three blunt questions: how do knowledge, liberation, and dispassion actually arise—demanding clarity rather than ritual.",
        limitNote:
          "The dialogue addresses an already reflective king rather than serving as a general beginner's manual.",
      },
      {
        id: "ag-111",
        section: "Chapter 1, verse 11 (ag:1.11)",
        url: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/1?v=ag:1.11",
        paraphrase:
          "Aṣṭāvakra replies starkly that whoever considers themselves bound stays bound, while whoever sees themselves as free is free—what the mind believes shapes its course.",
        limitNote:
          "Psychological framing must never trivialize material imprisonment, illness, or structural injustice.",
      },
      {
        id: "ag-21",
        section: "Chapter 2, verse 1 (ag:2.1)",
        url: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/2?v=ag:2.1",
        paraphrase:
          "Janaka voices stunned recognition: quiet, stainless awareness was present all along, and only confusion kept him hunting elsewhere.",
        limitNote:
          "Sudden insight in literature can feel exhilarating yet may fade without grounded daily conduct.",
      },
      {
        id: "ag-181",
        section: "Chapter 18, verse 1 (ag:18.1)",
        url: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/18?v=ag:18.1",
        paraphrase:
          "When clear understanding dawns, obsessive striving dissolves like a waking dream—pointing to ease rather than relentless self-improvement.",
        limitNote:
          "Radical non-striving risks sounding indifferent to obligations owed to dependents and neighbors.",
      },
    ],
    claims: [
      {
        id: "ag-c1",
        statement:
          "Mindset and self-identification silently manufacture much of the bondage people try to outrun.",
        evidenceIds: ["ag-11", "ag-111"],
        counterPrompt:
          "Where does reframing your mind empower you, and where does it unfairly blame victims of external harm?",
      },
      {
        id: "ag-c2",
        statement:
          "Clarity is recognized right where you stand rather than postponed until conditions are perfect.",
        evidenceIds: ["ag-21"],
        counterPrompt:
          "Can genuine peace coexist with fierce commitment to changing unfair conditions?",
      },
      {
        id: "ag-c3",
        statement:
          "Compulsive striving can keep the ego anxious even while claiming to pursue peace.",
        evidenceIds: ["ag-181"],
        counterPrompt:
          "How do we distinguish anxious perfectionism from healthy ambition and craft?",
      },
    ],
  },
  {
    id: "yoga-sutras",
    title: "Patañjali’s Yoga Sūtras",
    author: "Patañjali",
    mcpCorpus: "yoga",
    edition: "Viśvarūpa · CC BY 4.0 · 195 sūtras with public-domain Vivekananda translation links",
    verseCountLabel: "195 verses",
    thesis: "Freedom comes from steady daily practice that quiets mental turbulence—turning reactive habit into clear, ethical presence.",
    keyterms: [
      "Yoga Sutras",
      "Yoga Sūtras",
      "Patanjali",
      "Patañjali",
      "chitta",
      "vritti",
      "nirodha",
      "abhyasa",
      "vairagya",
      "ashtanga",
      "maitri",
    ],
    starterPrompts: [
      "Is quieting mental chatter a way to act more clearly, or a subtle way to check out of a messy world?",
      "Why pair persistent practice (abhyāsa) with non-attachment (vairāgya) instead of sheer willpower alone?",
      "Do ethics like friendliness and compassion belong at the core of mindfulness, or is calming the mind enough on its own?",
    ],
    connections: [
      { bookId: "bhagavad-gita", theme: "Steady discipline without anxious clinging" },
      { bookId: "ashtavakra-gita", theme: "Gradual training vs. immediate insight" },
      { bookId: "meditations", theme: "Daily practice of governing attention" },
    ],
    evidence: [
      {
        id: "ys-12",
        section: "Samādhipāda 1.2 (ys:1.2)",
        url: "https://visvarupa.pages.dev/explore/yoga-sutras/read/1?v=ys:1.2",
        paraphrase:
          "Patañjali defines yoga as restraining the restless mind-stuff (citta) from twisting into distracting waves (vṛttis).",
        limitNote:
          "Translators debate whether 'nirodha' means silencing thought completely or observing it without compulsion.",
      },
      {
        id: "ys-112",
        section: "Samādhipāda 1.12 (ys:1.12)",
        url: "https://visvarupa.pages.dev/explore/yoga-sutras/read/1?v=ys:1.12",
        paraphrase:
          "Mental steadiness grows only through two paired disciplines: patient, repeated practice (abhyāsa) and letting go of compulsive craving (vairāgya).",
        limitNote:
          "Practice without letting go breeds perfectionism; letting go without practice drifts into apathy.",
      },
      {
        id: "ys-133",
        section: "Samādhipāda 1.33 (ys:1.33)",
        url: "https://visvarupa.pages.dev/explore/yoga-sutras/read/1?v=ys:1.33",
        paraphrase:
          "Clarity of mind is explicitly linked to social attitudes: friendliness toward the happy, compassion for the suffering, joy for the virtuous, and equanimity toward the harmful.",
        limitNote:
          "Readers wrestle with when equanimity toward wrongdoing becomes unhelpful passivity.",
      },
      {
        id: "ys-229",
        section: "Sādhanapāda 2.29 (ys:2.29)",
        url: "https://visvarupa.pages.dev/explore/yoga-sutras/read/2?v=ys:2.29",
        paraphrase:
          "The eight limbs ground breath and meditation in ethical restraints (yamas) and personal observances (niyamas) from the very start.",
        limitNote:
          "Modern wellness culture often isolates physical posture from the demanding ethical limbs.",
      },
    ],
    claims: [
      {
        id: "ys-c1",
        statement:
          "Steadying a reactive mind requires balancing steady effort with letting go of rigid control.",
        evidenceIds: ["ys-12", "ys-112"],
        counterPrompt:
          "What concrete sign shows you're practicing healthy effort rather than perfectionist force?",
      },
      {
        id: "ys-c2",
        statement:
          "Inner calm cannot last if separated from everyday ethics toward other people.",
        evidenceIds: ["ys-133", "ys-229"],
        counterPrompt:
          "Should modern mindfulness be critiqued when it strips away ethics like non-harm and honesty?",
      },
      {
        id: "ys-c3",
        statement:
          "Choosing equanimity toward harmful people protects clarity without endorsing their behavior.",
        evidenceIds: ["ys-133"],
        counterPrompt:
          "When does staying calm stop serving justice and start enabling repeated harm?",
      },
    ],
  },
];

const classicBooks: Book[] = entries.map(([id, title, author, genre, thesis], coverIndex) => {
  const pilot = pilotCards[id];
  return {
    id,
    title,
    author,
    genre,
    thesis,
    coverIndex,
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

const modernBooks: Book[] = modernEntries.map((entry) => ({
  id: entry.id,
  title: entry.title,
  author: entry.author,
  genre: entry.genre,
  thesis: entry.thesis,
  coverUrl: `/covers/${entry.id}.jpg`,
  source: "sample",
  collection: "modern",
  templateSource: "curated",
  starterPrompts: entry.starterPrompts,
  connections: entry.connections,
  reference: `Contemporary novel (${entry.year}). Introductory discussion prompt only—no copyrighted text is included. Upload your own PDF to debate with passages from your edition.`,
}));

const sacredBooks: Book[] = sacredEntries.map((entry) => ({
  id: entry.id,
  title: entry.title,
  author: entry.author,
  genre: "Sacred texts",
  thesis: entry.thesis,
  coverUrl: `/covers/${entry.id}.webp`,
  source: "sample",
  collection: "sacred",
  mcpCorpus: entry.mcpCorpus,
  templateSource: "curated",
  edition: entry.edition,
  cardVersion: "v1-visvarupa",
  keyterms: entry.keyterms,
  starterPrompts: entry.starterPrompts,
  claims: entry.claims,
  evidence: entry.evidence,
  connections: entry.connections,
  reference: `Classical Indian Sacred Text (${entry.verseCountLabel}) indexed live via Viśvarūpa MCP · graph data CC BY 4.0. Verified verse loci link directly to the Viśvarūpa reader.`,
}));

export const books: Book[] = [...classicBooks, ...modernBooks, ...sacredBooks].map((book) => ({
  ...book,
  ...(BOOK_AUDIO_PROFILES[book.id] ? { audioProfile: BOOK_AUDIO_PROFILES[book.id] } : {}),
}));
