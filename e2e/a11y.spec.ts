import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const route of ["/", "/app/#/library", "/app/#/flashcards"]) {
  test(`WCAG 2.2 AA axe scan has zero critical/serious violations on ${route}`, async ({
    page,
  }) => {
    await page.goto(route);
    await page.waitForLoadState("networkidle");

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();

    const blockers = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious"
    );
    expect(
      blockers,
      blockers.map((v) => `${v.id} (${v.impact}): ${v.description}`).join("\n")
    ).toEqual([]);
  });
}
