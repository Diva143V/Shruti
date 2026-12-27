import { expect, test } from "@playwright/test";

test("landing page loads and links to the Shruti workspace", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Shruti/i);
  const workspaceLink = page.locator('a[href*="/app"]').first();
  await expect(workspaceLink).toBeVisible();
});

test("workspace loads catalog, supports command palette, flashcards, and graph", async ({
  page,
}) => {
  await page.goto("/app/#/library");
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await expect(page.getByText(/Demo mode/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Theme:/i })).toHaveCount(0);

  // Open Command Palette via Ctrl+K / Meta+K and close with Escape.
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: /Command palette search/i })).toBeVisible();
  await page.keyboard.press("Escape");

  // Navigate to Flashcards.
  await page.goto("/app/#/flashcards");
  await expect(page.getByRole("heading", { name: /Reading Flashcards/i })).toBeVisible();

  // Navigate to Knowledge Graph.
  await page.goto("/app/#/graph");
  await expect(page.getByRole("heading", { name: /Knowledge Graph/i })).toBeVisible();
});
