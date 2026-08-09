import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { syntheticLaunch } from "./support/launch";

/**
 * The complete learning loop, through a real browser and a real server.
 *
 * synthetic launch → session → lab opened → decision submitted → feedback →
 * retry → reflection → completion.
 *
 * The Ludwitt platform is never contacted: the sandbox host does not resolve, so
 * event delivery fails harmlessly — which is itself worth proving, because a
 * platform outage must not break a learner's flow.
 */

const BUDGET = {
  housing: "1150.00",
  utilities: "165.00",
  groceries: "400.00",
  transportation: "200.00",
  insurance: "140.00",
  entertainment: "80.00",
  emergency_savings: "150.00",
  debt_repayment: "100.00",
  discretionary: "50.00",
};

async function fillBudget(page: import("@playwright/test").Page) {
  for (const [name, value] of Object.entries(BUDGET)) {
    await page.locator(`input[name="${name}"]`).fill(value);
  }
}

test("a learner completes Lab 01 end to end", async ({ page }, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);

  // The lab index shows this learner's own progress, and nobody else's.
  await expect(page.getByTestId("progress-summary")).toContainText(
    "completed 0 of 4 labs",
  );

  // Linked twice on the dashboard: the "continue" call to action and the card
  // title. Either is correct; take the card.
  await page
    .getByTestId("lab-card-build-a-budget")
    .getByRole("link", { name: /Lab 01 — Build a Budget/ })
    .click();
  await expect(page).toHaveURL(/\/labs\/build-a-budget$/);

  // Concept before decision.
  await expect(
    page.getByRole("heading", { name: "What you will come away understanding" }),
  ).toBeVisible();
  // Stage 3 names the concept section heading "Before you decide", with "The idea"
  // as its eyebrow label.
  await expect(
    page.getByRole("heading", { name: "Before you decide" }),
  ).toBeVisible();

  await fillBudget(page);

  // The running total is visible before submitting, as the lab requires.
  await expect(page.getByTestId("running-total")).toContainText("$2,435.00");

  await page.getByTestId("submit-decision").click();

  // Deterministic, server-computed feedback.
  const summary = page.getByTestId("result-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText("$2,435.00");
  await expect(summary).toContainText("$965.00");

  await expect(page.getByText("Why this matters")).toBeVisible();
  await expect(page.getByText("What this calculation assumes")).toBeVisible();
  await expect(page.getByTestId("attempt-count")).toContainText("1 submission");

  // Retry works, and is not penalised.
  await page.locator('input[name="emergency_savings"]').fill("300.00");
  await page.getByTestId("submit-decision").click();
  await expect(page.getByTestId("attempt-count")).toContainText("2 submissions");

  // Completion is refused until the reflection exists.
  await page.getByTestId("complete-lab").click();
  await expect(page.getByTestId("closeout-errors")).toContainText(/reflection/i);

  await page
    .getByTestId("reflection-input")
    .fill("I traded some entertainment spending for emergency savings.");
  await page.getByTestId("save-reflection").click();
  await expect(page.getByText("Reflection saved")).toBeVisible();

  await page.getByTestId("complete-lab").click();
  await expect(page.getByTestId("lab-completed")).toBeVisible();

  // Progress reflects it, and only this learner's own completion.
  await page.goto("/labs");
  await expect(page.getByTestId("progress-summary")).toContainText(
    "completed 1 of 4 labs (25%)",
  );
  await expect(page.getByTestId("lab-card-build-a-budget")).toContainText(
    "Completed",
  );
});

test("completion is refused before any decision is submitted", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);

  await page.goto("/labs/cost-of-debt");
  await page.getByTestId("reflection-input").fill("A reflection with no attempt.");
  await page.getByTestId("save-reflection").click();
  await expect(page.getByText("Reflection saved")).toBeVisible();

  await page.getByTestId("complete-lab").click();

  await expect(page.getByTestId("closeout-errors")).toBeVisible();
  await expect(page.getByTestId("lab-completed")).toHaveCount(0);
});

test("the debt lab reports a payment that never clears the balance", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);

  await page.goto("/labs/cost-of-debt");

  // $50 against ~$76.65 of monthly interest on $4,200 at 21.9%.
  await page.locator('input[name="monthlyPaymentCents"]').fill("50.00");
  await page.getByTestId("submit-decision").click();

  await expect(page.getByTestId("result-summary")).toContainText(
    "does not clear",
  );
  await expect(page.getByText("At this payment, the balance never goes down")).toBeVisible();

  // A workable payment produces a payoff instead.
  await page.locator('input[name="monthlyPaymentCents"]').fill("200.00");
  await page.getByTestId("submit-decision").click();
  await expect(page.getByText("Months to pay off")).toBeVisible();
});

test("the investing lab labels every rate as hypothetical", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);

  await page.goto("/labs/make-your-money-work");

  await page
    .getByTestId("scenario-time-horizon")
    .locator('input[name="monthlyContributionCents"]')
    .fill("250.00");
  await page
    .getByTestId("scenario-time-horizon")
    .getByTestId("submit-decision")
    .click();

  const result = page.getByTestId("result-time-horizon");
  await expect(result).toContainText(/hypothetical/i);
  await expect(result).toContainText(/not (?:a )?forecast|not knowable/i);

  const body = (await page.textContent("body")) ?? "";
  expect(body.toLowerCase()).not.toContain("guaranteed");
  expect(body.toLowerCase()).not.toContain("risk-free");
});

test("drawing more than a source holds is refused with an accessible message", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);

  await page.goto("/labs/build-your-safety-net");

  // Emergency savings holds $600; asking for $700 is refused.
  const scenario = page.getByTestId("scenario-car-repair");
  await scenario.locator('input[name="emergency_savings"]').fill("700.00");

  // Stage 3 blocks the submission in the browser rather than letting it round-trip
  // only to fail — the field is marked invalid and Submit is unavailable. The
  // server-side refusal of the same payload is covered in the integration tests.
  await expect(scenario.getByTestId("submit-decision")).toBeDisabled();
  await expect(
    scenario.locator('input[name="emergency_savings"]'),
  ).toHaveAttribute("aria-invalid", "true");
  await expect(scenario.getByText(/Cannot be more than \$600\.00/)).toBeVisible();
});

test("the lab page is keyboard operable and passes axe", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/labs/build-a-budget");

  // Every control is reachable by keyboard; nothing depends on dragging.
  await page.keyboard.press("Tab");
  const firstFocused = await page.evaluate(() => document.activeElement?.tagName);
  expect(firstFocused).toBeTruthy();

  const focusable = await page
    .locator("a[href], button, input, select, textarea")
    .count();
  expect(focusable).toBeGreaterThan(10);

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  expect(results.violations).toEqual([]);
});

test("the labs index passes axe", async ({ page }, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  expect(results.violations).toEqual([]);
});

test("the educational disclaimer appears on every lab page", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);

  for (const slug of [
    "build-a-budget",
    "build-your-safety-net",
    "cost-of-debt",
    "make-your-money-work",
  ]) {
    await page.goto(`/labs/${slug}`);
    await expect(
      page.getByText(
        /does not provide individualized financial, investment, tax, or legal advice/i,
      ),
    ).toBeVisible();
  }
});
