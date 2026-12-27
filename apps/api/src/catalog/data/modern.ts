import type { Book, BookConnection } from "@book-tale/shared";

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

export const modernBooks: Book[] = modernEntries.map((entry) => ({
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

