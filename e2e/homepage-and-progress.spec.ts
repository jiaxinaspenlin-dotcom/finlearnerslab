import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { syntheticLaunch } from "./support/launch";

/**
 * The public homepage and the learner's progress area.
 *
 * The homepage serves two audiences: a visitor with no session, who must
 * understand that learning opens through Ludwitt/Hult; and a learner with one,
 * who should be a single click from where they left off.
 */

test("the homepage presents the product to a visitor with no session", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: "FinLearnersLab" })).toBeVisible();
  await expect(
    page.getByText("Financial experiments for real life."),
  ).toBeVisible();

  // The learning loop, in the open.
  for (const step of [
    "Learn",
    "Decide",
    "See the result",
    "Understand why",
    "Try again",
    "Reflect",
  ]) {
    await expect(page.getByText(step, { exact: true })).toBeVisible();
  }

  // All four labs are described, even without a session.
  for (const title of [
    "Lab 01 — Build a Budget",
    "Lab 02 — Build Your Safety Net",
    "Lab 03 — Understand the Cost of Debt",
    "Lab 04 — Make Your Money Work",
  ]) {
    await expect(page.getByText(title)).toBeVisible();
  }

  await expect(page.getByTestId("launch-notice")).toBeVisible();
  await expect(page.getByTestId("continue-learning")).toHaveCount(0);
});

test("the disclaimer is prominent, not buried in a footer", async ({ page }) => {
  await page.goto("/");

  const disclaimers = page.getByTestId("disclaimer");
  await expect(disclaimers.first()).toBeVisible();

  // One in the body of the page, one in the footer.
  expect(await disclaimers.count()).toBeGreaterThanOrEqual(2);

  await expect(
    page
      .getByText(
        /does not provide individualized financial, investment, tax, or legal advice/i,
      )
      .first(),
  ).toBeVisible();
});

test("the homepage offers a learner their next step", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/");

  await expect(page.getByTestId("home-progress")).toContainText(
    "completed 0 of 4 labs",
  );

  await page.getByTestId("continue-learning").click();
  await expect(page).toHaveURL(/\/labs\/build-a-budget$/);
});

test("the progress page shows only the learner's own record", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/progress");

  await expect(
    page.getByRole("heading", { level: 1, name: "Your own record" }),
  ).toBeVisible();
  await expect(page.getByTestId("progress-summary")).toContainText(
    "completed 0 of 4 labs",
  );

  const main = (await page.locator("main").innerText()).toLowerCase();
  for (const forbidden of [
    "leaderboard",
    "percentile",
    "compared with",
    "streak",
    "your score",
    "ranked",
  ]) {
    expect(main, `should not contain "${forbidden}"`).not.toContain(forbidden);
  }

  // The page states the policy in as many words.
  expect(main).toContain("does not rank learners");
});

test("progress updates after a submission", async ({ page }, testInfo) => {
  await syntheticLaunch(page, testInfo);

  await page.goto("/labs/cost-of-debt");
  await page.locator('input[name="monthlyPaymentCents"]').fill("200.00");
  await page.getByTestId("submit-decision").click();
  await expect(page.getByTestId("result-summary")).toBeVisible();

  await page.goto("/progress");
  await expect(page.getByTestId("progress-summary")).toContainText(
    "submitted 1 decision",
  );
  await expect(page.getByTestId("recent-activity")).toContainText(
    "Submitted a decision",
  );
});

test.describe("accessibility sweep", () => {
  const scan = async (page: import("@playwright/test").Page) => {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    return results.violations;
  };

  test("public pages have no violations", async ({ page }) => {
    await page.goto("/");
    expect(await scan(page)).toEqual([]);

    await page.goto("/launch/error");
    expect(await scan(page)).toEqual([]);
  });

  test("every learner page has no violations", async ({ page }, testInfo) => {
    await syntheticLaunch(page, testInfo);

    for (const path of [
      "/labs",
      "/progress",
      "/labs/build-a-budget",
      "/labs/build-your-safety-net",
      "/labs/cost-of-debt",
      "/labs/make-your-money-work",
    ]) {
      await page.goto(path);
      expect(await scan(page), `violations on ${path}`).toEqual([]);
    }
  });

  test("the feedback and reflection states have no violations", async ({
    page,
  }, testInfo) => {
    await syntheticLaunch(page, testInfo);
    await page.goto("/labs/cost-of-debt");

    await page.locator('input[name="monthlyPaymentCents"]').fill("200.00");
    await page.getByTestId("submit-decision").click();
    await expect(page.getByTestId("result-summary")).toBeVisible();

    // Feedback rendered, including charts.
    expect(await scan(page)).toEqual([]);

    await page.getByTestId("reflection-input").fill("A reflection.");
    await page.getByTestId("save-reflection").click();
    await expect(page.getByText("Reflection saved")).toBeVisible();

    await page.getByTestId("complete-lab").click();
    await expect(page.getByTestId("lab-completed")).toBeVisible();

    // Completion state.
    expect(await scan(page)).toEqual([]);
  });
});

test("the launch error page reveals nothing and stays noindex", async ({
  page,
}) => {
  await page.goto("/launch/error");

  await expect(
    page.getByRole("heading", { name: "Launch FinLearnersLab from Ludwitt/Hult." }),
  ).toBeVisible();

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );

  const main = (await page.locator("main").innerText()).toLowerCase();
  for (const leak of [
    "bad_signature",
    "expired",
    "app_id_mismatch",
    "jwt",
    "token",
    "secret",
    "stack",
  ]) {
    expect(main, `should not contain "${leak}"`).not.toContain(leak);
  }
});
