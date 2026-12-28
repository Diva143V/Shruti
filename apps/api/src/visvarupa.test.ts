import assert from "node:assert/strict";
import test from "node:test";
import type { Book } from "@book-tale/shared";
import {
  clearVisvarupaCache,
  extractSearchTerms,
  extractVisvarupaLocusFromUrl,
  fetchVisvarupaChapter,
  fetchVisvarupaVerseByLocus,
  fetchVisvarupaVerses,
  parseFullSacredVerse,
  parseSearchLoci,
  parseVerseMarkdown,
  searchVisvarupaCanon,
  selectAnchorLoci,
} from "./visvarupa.js";

const gitaBook: Book = {
  id: "bhagavad-gita",
  title: "Bhagavad Gītā",
  author: "Vyāsa",
  genre: "Sacred texts",
  thesis: "Acting without attachment to outcomes can sustain moral accountability.",
  reference: "Viśvarūpa CC BY 4.0",
  source: "sample",
  collection: "sacred",
  mcpCorpus: "gita",
  keyterms: ["karma", "niṣkāma karma", "dharma"],
};

const BG_247_SAMPLE = [
  "### Bhagavad Gītā 2.47 · [`bg:2.47`](https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.47)",
  "",
  "*Sāṅkhya Yoga* · verse 47 of 72",
  "",
  "**Speaker:** Śrī Kṛṣṇa",
  "",
  "**English** (Swami Swarupananda, Public domain (published 1909)): Thy right is to work only; but never to the fruits thereof. Be thou not the producer of the fruits of (thy) actions; neither let thy attachment be towards inaction.",
  "",
  "[Open in the Viśvarūpa reader](https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.47)",
].join("\n");

const MBH_62447_SAMPLE = [
  "### Mahābhārata 6.24.47 · [`mbh:6.24.47`](https://visvarupa.pages.dev/explore/mahabharata/read/6.24?v=mbh:6.24.47)",
  "",
  "*Bhīṣmaparvan* · verse 47 of 72",
  "",
  "*Mahābhārata, BORI Critical Edition – electronic text is not redistributable (© BORI 1999 (electronic text) – local use only; packs cite loci + short quotes); the verse is cited by address and short quotation only.*",
  "",
  "**English** (K. M. Ganguli, public domain; Public-domain English aligned by section, not by verse: the excerpt opens the section that contains this verse.)",
  "*Section XXVI (Bhagavad Gita Chapter II)* — Sanjaya said, Unto him thus possessed with pity, his eyes filled with tears... [read the section](https://visvarupa.pages.dev/explore/mahabharata/read/6.24?v=mbh:6.24.47)",
  "",
  "[Open in the Viśvarūpa reader](https://visvarupa.pages.dev/explore/mahabharata/read/6.24?v=mbh:6.24.47)",
].join("\n");

test("extractSearchTerms strips diacritics/stopwords and falls back to book keyterms", () => {
  assert.deepEqual(extractSearchTerms("How does niṣkāma karma justify duty?", []), [
    "niskama",
    "karma",
    "duty",
  ]);
  assert.deepEqual(extractSearchTerms("Why would that matter today?", ["dharma", "karma"]), [
    "dharma",
    "karma",
  ]);
});

test("parseSearchLoci extracts unique verse loci and ignores no-match responses", () => {
  const md = [
    "1. [**karma**](https://visvarupa.pages.dev/x) — concept · first cited `bg:1.15`",
    "2. [**karma again**](https://visvarupa.pages.dev/y) — concept · first cited `bg:1.15`",
    "3. [**niṣkāma karma**](https://visvarupa.pages.dev/z) — concept · first cited `bg:2.43`",
  ].join("\n");
  assert.deepEqual(parseSearchLoci(md), ["bg:1.15", "bg:2.43"]);
  assert.deepEqual(parseSearchLoci("No match for **foo** in the Sacred Texts."), []);
});

test("parseVerseMarkdown parses verse-aligned and non-redistributable section-aligned outputs", () => {
  const bg = parseVerseMarkdown(BG_247_SAMPLE, "bg:2.47");
  assert.ok(bg);
  assert.equal(bg.locus, "bg:2.47");
  assert.equal(bg.label, "Bhagavad Gītā 2.47");
  assert.equal(bg.url, "https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.47");
  assert.match(bg.excerpt ?? "", /Thy right is to work only/i);

  const mbh = parseVerseMarkdown(MBH_62447_SAMPLE, "mbh:6.24.47");
  assert.ok(mbh);
  assert.equal(mbh.locus, "mbh:6.24.47");
  assert.equal(mbh.url, "https://visvarupa.pages.dev/explore/mahabharata/read/6.24?v=mbh:6.24.47");
  assert.doesNotMatch(mbh.excerpt ?? "", /not redistributable/i);
  assert.doesNotMatch(mbh.excerpt ?? "", /read the section/i);
});

test("parseVerseMarkdown rejects untrusted non-visvarupa URLs and unknown verses", () => {
  const evil = BG_247_SAMPLE.replaceAll("https://visvarupa.pages.dev", "https://evil.example");
  assert.equal(parseVerseMarkdown(evil, "bg:2.47"), null);
  assert.equal(
    parseVerseMarkdown(
      "The Thirteen Principal Upaniṣads has no chapter “isa”, so up:isa.1 does not exist.",
      "up:isa.1"
    ),
    null
  );
});

test("fetchVisvarupaVerses handles non-sacred books, SSE responses, HTTP errors, and caching", async () => {
  clearVisvarupaCache();
  const nonSacred: Book = {
    ...gitaBook,
    id: "on-liberty",
    mcpCorpus: undefined,
    collection: "classics",
  };
  assert.deepEqual(await fetchVisvarupaVerses(nonSacred, "harm principle"), []);

  const mockFetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      params?: { name?: string; arguments?: { locus?: string } };
    };
    const toolName = body.params?.name;
    const text =
      toolName === "search_canon"
        ? "1. [**niṣkāma karma**](https://visvarupa.pages.dev/x) — concept · first cited `bg:2.47`"
        : BG_247_SAMPLE;
    return new Response(
      `event: message\ndata: ${JSON.stringify({ result: { content: [{ type: "text", text }] } })}\n\n`,
      { status: 200, headers: { "Content-Type": "text/event-stream" } }
    );
  };

  const refs = await fetchVisvarupaVerses(gitaBook, "karma", { fetchImpl: mockFetch });
  assert.equal(refs.length, 1);
  assert.equal(refs[0].locus, "bg:2.47");

  const failingFetch: typeof fetch = async () => new Response("server error", { status: 500 });
  assert.deepEqual(await fetchVisvarupaVerses(gitaBook, "karma", { fetchImpl: failingFetch }), []);

  const prevFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (url, init) => {
    calls += 1;
    return mockFetch(url, init);
  }) as typeof fetch;
  try {
    const first = await fetchVisvarupaVerses(gitaBook, "karma");
    const callsAfterFirst = calls;
    const second = await fetchVisvarupaVerses(gitaBook, "karma");
    assert.equal(first.length, 1);
    assert.equal(second.length, 1);
    assert.ok(callsAfterFirst >= 2);
    assert.equal(calls, callsAfterFirst);
  } finally {
    globalThis.fetch = prevFetch;
    clearVisvarupaCache();
  }
});

test("selectAnchorLoci matches curated verified verse anchors for relevant terms", () => {
  const withEvidence: Book = {
    ...gitaBook,
    evidence: [
      {
        id: "gita-247",
        section: "Chapter 2, verse 47 (bg:2.47)",
        paraphrase: "Action itself is yours, never guaranteed results or fruits.",
        url: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.47",
      },
      {
        id: "gita-319",
        section: "Chapter 3, verse 19 (bg:3.19)",
        paraphrase: "Perform your required task steadily without selfish clinging.",
        url: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/3?v=bg:3.19",
      },
    ],
  };
  assert.deepEqual(selectAnchorLoci(withEvidence, ["karma", "results"]), ["bg:2.47"]);
});

test("extractVisvarupaLocusFromUrl and fetchVisvarupaVerseByLocus validate origin, corpus prefix, and parse live verses", async () => {
  assert.equal(
    extractVisvarupaLocusFromUrl(
      "https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.47"
    ),
    "bg:2.47"
  );
  assert.equal(extractVisvarupaLocusFromUrl("https://evil.example/?v=bg:2.47"), null);
  assert.equal(extractVisvarupaLocusFromUrl("https://visvarupa.pages.dev/x?v=bad/locus"), null);

  const mockFetch: typeof fetch = async () =>
    new Response(
      `event: message\ndata: ${JSON.stringify({ result: { content: [{ type: "text", text: BG_247_SAMPLE }] } })}\n\n`,
      { status: 200, headers: { "Content-Type": "text/event-stream" } }
    );

  // Cross-corpus locus must be rejected before calling fetch
  assert.equal(
    await fetchVisvarupaVerseByLocus(gitaBook, "mbh:1.1.209", { fetchImpl: mockFetch }),
    null
  );

  const ref = await fetchVisvarupaVerseByLocus(gitaBook, "bg:2.47", { fetchImpl: mockFetch });
  assert.ok(ref);
  assert.equal(ref.locus, "bg:2.47");
  assert.match(ref.excerpt ?? "", /fruits thereof/i);
});

test("parseFullSacredVerse, fetchVisvarupaChapter, and searchVisvarupaCanon handle structuredContent", async () => {
  const structuredVerse = {
    locus: "bg:2.47",
    label: "Bhagavad Gītā 2.47",
    chapter: { path: "2", name: "Sāṅkhya Yoga", verses: 2 },
    verse: "47",
    sanskrit: {
      devanagari: "कर्मण्येवाधिकारस्ते",
      iast: "karmaṇyevādhikāraste",
      source: "The Gita Initiative",
    },
    english: {
      verse_aligned: [
        {
          text: "Thy right is to work only; but never to the fruits thereof. ".repeat(6).trim(),
          translator: "Swami Swarupananda",
        },
      ],
    },
    speaker: { speaker: "Śrī Kṛṣṇa" },
    linked_entities: [
      {
        label: "niṣkāma karma",
        kind: "concept",
        url: "https://visvarupa.pages.dev/explore/bhagavad-gita/focus/gita:concept%2Fnishkama-karma",
      },
    ],
    parallels: [
      {
        other: "mbh:6.24.47",
        other_label: "Mahābhārata 6.24.47",
        url: "https://visvarupa.pages.dev/explore/mahabharata/read/6.24?v=mbh:6.24.47",
      },
    ],
    url: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.47",
  };

  const full = parseFullSacredVerse(
    { text: "### Bhagavad Gītā 2.47", structuredContent: structuredVerse },
    "bg:2.47"
  );
  assert.ok(full);
  assert.equal(full.devanagari, "कर्मण्येवाधिकारस्ते");
  assert.equal(full.iast, "karmaṇyevādhikāraste");
  assert.equal(full.speaker, "Śrī Kṛṣṇa");
  assert.ok(full.english.length > 260, "full reader English must not be truncated at 260 chars");
  assert.equal(full.entities.length, 1);
  assert.equal(full.parallels.length, 1);

  const chapterFetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      params?: { name?: string; arguments?: { locus?: string } };
    };
    if (body.params?.name === "search_canon") {
      return new Response(
        JSON.stringify({
          result: {
            content: [
              { type: "text", text: "1. [**niṣkāma karma**](https://visvarupa.pages.dev/x)" },
            ],
            structuredContent: {
              results: [
                {
                  id: "gita:concept/nishkama-karma",
                  label: "niṣkāma karma",
                  kind: "concept",
                  first_cited: "bg:2.47",
                  url: "https://visvarupa.pages.dev/explore/bhagavad-gita/focus/gita:concept%2Fnishkama-karma",
                },
              ],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    const locus = body.params?.arguments?.locus ?? "bg:2.1";
    const num = locus.split(".").pop() ?? "1";
    return new Response(
      JSON.stringify({
        result: {
          content: [{ type: "text", text: `### Bhagavad Gītā 2.${num}` }],
          structuredContent: {
            ...structuredVerse,
            locus,
            verse: num,
            label: `Bhagavad Gītā 2.${num}`,
          },
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const chapter = await fetchVisvarupaChapter(gitaBook, "2", {
    fetchImpl: chapterFetch,
    startVerse: 1,
    limit: 10,
  });
  assert.equal(chapter.source, "visvarupa-live");
  assert.equal(chapter.totalInChapter, 2);
  assert.equal(chapter.verses.length, 2);
  assert.equal(chapter.hasMore, false);

  const search = await searchVisvarupaCanon(gitaBook, "karma", { fetchImpl: chapterFetch });
  assert.equal(search.source, "visvarupa-live");
  assert.equal(search.hits.length, 1);
  assert.equal(search.hits[0].locus, "bg:2.47");
});

test("fetchVisvarupaChapter collapses identical section-aligned English (Mahabharata/Ramayana) to 1 card", async () => {
  const mbhBook: Book = { ...gitaBook, id: "mahabharata", title: "Mahābhārata", mcpCorpus: "mbh" };
  let fetchCount = 0;
  const mbhFetch: typeof fetch = async (_url, init) => {
    fetchCount += 1;
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      params?: { arguments?: { locus?: string } };
    };
    const locus = body.params?.arguments?.locus ?? "mbh:1.1.1";
    const num = locus.split(".").pop() ?? "1";
    return new Response(
      JSON.stringify({
        result: {
          content: [{ type: "text", text: `### Mahābhārata 1.1.${num}` }],
          structuredContent: {
            locus,
            verse: num,
            label: `Mahābhārata 1.1.${num}`,
            chapter: { path: "1.1", name: "Anukramanika", verses: 209 },
            sanskrit: null,
            english: {
              section_aligned: [
                {
                  title: "Section I · Anukramanika Parva",
                  translator: "K. M. Ganguli",
                  excerpt:
                    "Om! Having bowed down to Narayana and Nara, the most exalted male being...",
                },
              ],
            },
            url: `https://visvarupa.pages.dev/explore/mahabharata/read/1.1?v=${locus}`,
          },
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const chapter = await fetchVisvarupaChapter(mbhBook, "1.1", {
    fetchImpl: mbhFetch,
    startVerse: 1,
    limit: 25,
  });
  assert.equal(chapter.source, "visvarupa-live");
  assert.equal(chapter.verses.length, 1);
  assert.equal(chapter.verses[0].sectionAligned, true);
  assert.equal(chapter.hasMore, false);
  assert.equal(fetchCount, 2);
});

test("chapter pagination reports an unavailable page if a middle verse fails", async () => {
  let failMiddle = true;
  const chapterFetch: typeof fetch = async (_url, init) => {
    const locus = JSON.parse(String(init?.body)).params.arguments.locus as string;
    const verse = locus.split(".").at(-1);
    if (failMiddle && verse === "2") return new Response(null, { status: 503 });
    return new Response(
      JSON.stringify({
        result: {
          content: [{ type: "text", text: "A verse" }],
          structuredContent: {
            locus,
            verse,
            label: locus,
            chapter: { path: "1", verses: 4 },
            english: { full: [{ text: "A verse" }] },
            url: `https://visvarupa.pages.dev/explore/bhagavad-gita/read/1?v=${locus}`,
          },
        },
      })
    );
  };

  const first = await fetchVisvarupaChapter(gitaBook, "1", { limit: 3, fetchImpl: chapterFetch });
  assert.equal(first.source, "offline-or-unavailable");
  assert.deepEqual(first.verses, []);
  assert.equal(first.hasMore, false);

  failMiddle = false;
  const retry = await fetchVisvarupaChapter(gitaBook, "1", { limit: 3, fetchImpl: chapterFetch });
  assert.equal(retry.source, "visvarupa-live");
  assert.deepEqual(
    retry.verses.map(({ locus }) => locus),
    ["bg:1.1", "bg:1.2", "bg:1.3"]
  );
  assert.equal(retry.hasMore, true);
});
