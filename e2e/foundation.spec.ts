import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * Foundation smoke + accessibility baseline.
 *
 * Stage 3 adds the full journey (synthetic launch → lab → submission → events →
 * completion). This file proves the harness itself works end to end now, so that
 * later stages are adding tests rather than debugging infrastructure.
 */

test("homepage renders the product identity", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: "FinLab" })).toBeVisible();
  await expect(page.getByText("Financial experiments for real life.")).toBeVisible();
});

test("homepage shows the educational disclaimer", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByText(/does not provide individualized financial, investment, tax, or legal advice/i),
  ).toBeVisible();
});

test("homepage has no detectable accessibility violations", async ({ page }) => {
  await page.goto("/");

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  expect(results.violations).toEqual([]);
});
