import { expect, test } from "@playwright/test";
import { sacredBooks } from "../apps/api/src/catalog/data/sacred";
import { getSacredOverview } from "../apps/api/src/catalog/sacredSyllabus";

const book = sacredBooks.find(({ id }) => id === "bhagavad-gita")!;
const overview = getSacredOverview(book);
const verse = (locus: string, label: string, english = label) => ({
  locus,
  label,
  english,
  entities: [],
  parallels: [],
  url: `https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=${locus}`,
});

test("retry fetches the current chapter and a search hit stays on the requested verse", async ({
  page,
}) => {
  let chapterRequests = 0;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/sacred/chapter")) {
      chapterRequests++;
      if (chapterRequests === 1)
        return route.fulfill({ status: 503, json: { error: "Unavailable" } });
      return route.fulfill({
        json: {
          chapterName: "Chapter one",
          source: "visvarupa-live",
          hasMore: false,
          verses: [verse("bg:1.1", "Original chapter", "Original chapter text")],
        },
      });
    }
    if (path.endsWith("/sacred/verse"))
      return route.fulfill({
        json: {
          verse: verse("bg:2.47", "Requested verse", "Requested verse text"),
        },
      });
    if (path.endsWith("/sacred/search"))
      return route.fulfill({
        json: {
          source: "visvarupa-live",
          hits: [
            { id: "hit", label: "Duty", locus: "bg:2.47", url: "https://visvarupa.pages.dev/" },
          ],
        },
      });
    if (path.endsWith("/sacred/overview")) return route.fulfill({ json: overview });
    const mocks: Record<string, unknown> = {
      "/api/health": { status: "ok", mode: "demo" },
      "/api/auth/me": {
        authEnabled: true,
        authenticated: true,
        user: { id: "reader", username: "Reader" },
      },
      "/api/books": [book],
      "/api/journal": { entries: [] },
    };
    return route.fulfill({ json: mocks[path] ?? {} });
  });
  await page.goto("/app/#/story/bhagavad-gita");
  await page.getByRole("button", { name: "Read Verses", exact: true }).click();
  await page.getByRole("button", { name: "Retry live load" }).click();
  await expect(page.getByText("Original chapter text", { exact: true })).toBeVisible();

  await page.getByRole("searchbox", { name: "Search sacred canon" }).fill("duty");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: "Read verse", exact: true }).click();
  await expect(page.getByText("Requested verse text", { exact: true })).toBeVisible();
  await expect(page.getByText("Original chapter text", { exact: true })).toHaveCount(0);
  expect(chapterRequests).toBe(2);
});

test("long passages fall back to browser narration when live synthesis fails", async ({ page }) => {
  const speechRequests: string[] = [];
  await page.addInitScript(() => {
    const local = { name: "Local English", lang: "en-IN", localService: true, default: true };
    const online = { name: "Natural English", lang: "en-IN", localService: false, default: false };
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: class {
        constructor(readonly text: string) {}
      },
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => [local, online],
        speak(utterance: SpeechSynthesisUtterance) {
          setTimeout(() => {
            const root = document.documentElement;
            if (utterance.voice?.name === online.name) {
              root.dataset.onlineAttempts = String(Number(root.dataset.onlineAttempts ?? 0) + 1);
              utterance.onerror?.({ error: "network", utterance } as SpeechSynthesisErrorEvent);
              return;
            }
            root.dataset.narrationVoice = utterance.voice?.name;
            utterance.onstart?.({ utterance } as SpeechSynthesisEvent);
            root.dataset.narrated = String(Number(root.dataset.narrated ?? 0) + 1);
            utterance.onend?.({ utterance } as SpeechSynthesisEvent);
          }, 30);
        },
        cancel() {},
      },
    });
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/voice/speak") {
      speechRequests.push(route.request().postDataJSON().text);
      return route.fulfill({ status: 502, json: { error: "TTS unavailable" } });
    }
    if (path.endsWith("/sacred/chapter"))
      return route.fulfill({
        json: {
          chapterName: "Chapter two",
          source: "visvarupa-live",
          hasMore: false,
          verses: [
            verse("bg:2.1", "Long verse", "These words are meant to be spoken aloud. ".repeat(100)),
          ],
        },
      });
    if (path.endsWith("/sacred/overview")) return route.fulfill({ json: overview });
    const mocks: Record<string, unknown> = {
      "/api/health": { status: "ok", mode: "live", voiceReady: true },
      "/api/auth/me": {
        authEnabled: true,
        authenticated: true,
        user: { id: "reader", username: "Reader" },
      },
      "/api/books": [book],
      "/api/journal": { entries: [] },
    };
    return route.fulfill({ json: mocks[path] ?? {} });
  });
  await page.goto("/app/#/story/bhagavad-gita");
  await page.getByRole("button", { name: "Read Verses", exact: true }).click();
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await expect.poll(() => speechRequests.length).toBeGreaterThan(1);
  await expect
    .poll(async () => Number(await page.locator("html").getAttribute("data-narrated")))
    .toBe(speechRequests.length);
  await expect(page.locator("html")).toHaveAttribute("data-narration-voice", "Local English");
  await expect(page.locator("html")).toHaveAttribute(
    "data-online-attempts",
    String(speechRequests.length)
  );
  expect(speechRequests.every((text) => text.length <= 2000)).toBe(true);
});
