import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { syntheticLaunch } from "./support/launch";

/**
 * Finance Brain.
 *
 * The property that matters most: the graph is never the only way to reach the
 * information. Everything a node conveys is also reachable in the list view, by
 * keyboard, without colour and without spatial reasoning.
 */

test("opens in graph view on desktop with concepts and connections", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "desktop default");

  await syntheticLaunch(page, testInfo);
  await page
    .getByRole("navigation", { name: "Learning" })
    .getByRole("link", { name: "Finance Brain" })
    .click();

  await expect(page).toHaveURL(/\/finance-brain$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "How the ideas connect" }),
  ).toBeVisible();

  await expect(page.getByTestId("view-graph")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByText(/\d+ concepts · \d+ connections/)).toBeVisible();
});

test("defaults to list view on a narrow viewport", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "mobile default");

  await syntheticLaunch(page, testInfo);
  await page.goto("/finance-brain");

  // A tiny canvas to drag around is not a mobile experience.
  await expect(page.getByTestId("view-list")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("finance-brain-list")).toBeVisible();
});

test("the list view carries the same concepts and labelled relationships", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/finance-brain");
  await page.getByTestId("view-list").click();

  const list = page.getByTestId("finance-brain-list");
  await expect(list).toBeVisible();

  // All four clusters, as real headings.
  for (const cluster of [
    "Money Management",
    "Financial Resilience",
    "Borrowing & Debt",
    "Saving & Investing",
  ]) {
    await expect(page.getByRole("heading", { name: cluster })).toBeVisible();
  }

  // Relationships read as sentences, not as unlabelled lines.
  await expect(list).toContainText("reduces reliance on");
  await expect(list).toContainText("determines");
});

test("selecting a concept opens its panel with definition, connections, and a CTA", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/finance-brain");
  await page.getByTestId("view-list").click();

  await page.getByRole("button", { name: "APR", exact: true }).click();

  const panel = page.getByTestId("concept-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("What it means");
  await expect(panel).toContainText("Why it matters");
  await expect(panel).toContainText("For example");
  await expect(panel).toContainText("How it connects");

  // Routes back into the existing curriculum rather than competing with it.
  const cta = page.getByTestId("concept-cta");
  await expect(cta).toContainText("Cost of Debt");
  await cta.click();
  await expect(page).toHaveURL(/\/labs\/cost-of-debt$/);
});

test("concept state is derived from the learner's own progress", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);

  await page.goto("/finance-brain");
  await page.getByTestId("view-list").click();
  await page.getByRole("button", { name: "APR", exact: true }).click();
  await expect(page.getByTestId("concept-state")).toHaveText("Not explored");

  // Submitting a decision in Lab 03 practises the concept.
  await page.goto("/labs/cost-of-debt");
  await page.locator('input[name="monthlyPaymentCents"]').fill("200.00");
  await page.getByTestId("submit-decision").click();
  await expect(page.getByTestId("result-summary")).toBeVisible();

  await page.goto("/finance-brain");
  await page.getByTestId("view-list").click();
  await page.getByRole("button", { name: "APR", exact: true }).click();
  await expect(page.getByTestId("concept-state")).toHaveText("Practised");
});

test("following a connection opens the related concept and is recorded internally", async ({
  page,
}, testInfo) => {
  const recorded: string[] = [];
  await page.route("**/api/finance-brain/activity", async (route) => {
    recorded.push(route.request().postData() ?? "");
    await route.continue();
  });

  await syntheticLaunch(page, testInfo);
  await page.goto("/finance-brain");
  await page.getByTestId("view-list").click();

  await page.getByRole("button", { name: "APR", exact: true }).click();
  await expect(page.getByTestId("concept-panel")).toContainText("APR");

  // Following a connection is a different action from opening a concept, and is
  // recorded as such — internally only.
  await page.getByTestId("follow-relationship").first().click();
  await expect.poll(() => recorded.join("|")).toContain("relationship_viewed");

  // It is never one of the four Ludwitt event names.
  const payloads = recorded.join("|");
  for (const platformEvent of [
    "lesson_started",
    "quiz_submitted",
    "lesson_completed",
    "session_heartbeat",
  ]) {
    expect(payloads).not.toContain(platformEvent);
  }
});

test("shows no mastery score or ranking", async ({ page }, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/finance-brain");

  // Scope to the rendered main content: `body` text also contains Next's RSC
  // payload, which is not what a learner reads.
  const main = ((await page.locator("main").innerText()) ?? "").toLowerCase();

  for (const forbidden of [
    "your score",
    "mastery",
    "rank",
    "leaderboard",
    "percentile",
    "points earned",
  ]) {
    expect(main, `should not contain "${forbidden}"`).not.toContain(forbidden);
  }

  // The page says so in as many words.
  expect(main).toContain("there is no score");
});

test("graph nodes are keyboard reachable and activatable", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "graph is desktop default");

  await syntheticLaunch(page, testInfo);
  await page.goto("/finance-brain");

  const node = page.getByRole("button", { name: /^Income\./ });
  await node.focus();
  await expect(node).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.getByTestId("concept-panel")).toContainText("Income");
});

test("reset view clears the selection", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "graph is desktop default");

  await syntheticLaunch(page, testInfo);
  await page.goto("/finance-brain");

  await page.getByRole("button", { name: /^Liquidity\./ }).click();
  await expect(page.getByTestId("concept-panel")).toContainText("Liquidity");

  await page.getByTestId("reset-view").click();
  await expect(page.getByTestId("concept-panel")).toContainText(
    "Choose a concept",
  );
});

test("the graph layout is stable between visits", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "graph is desktop default");

  await syntheticLaunch(page, testInfo);

  const positions = async () => {
    await page.goto("/finance-brain");
    return page.locator("svg circle").evaluateAll((nodes) =>
      nodes.map((node) => `${node.getAttribute("cx")},${node.getAttribute("cy")}`),
    );
  };

  const first = await positions();
  const second = await positions();

  expect(first.length).toBeGreaterThan(10);
  // A layout that rearranges every visit would make the map unrecognisable.
  expect(second).toEqual(first);
});

test("has no accessibility violations in either view", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/finance-brain");

  const graph = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(graph.violations).toEqual([]);

  await page.getByTestId("view-list").click();
  const list = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(list.violations).toEqual([]);
});
