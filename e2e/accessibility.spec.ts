import { expect, test } from "@playwright/test";

import { syntheticLaunch } from "./support/launch";

/**
 * Accessibility behaviours that axe cannot check for us.
 *
 * axe finds structural problems; these tests check that the product is actually
 * operable — a lab completable with only a keyboard, a layout that does not
 * overflow on a narrow screen, and a UI that stays understandable with all
 * motion removed.
 */

test.describe("reduced motion", () => {
  // `page.emulateMedia` rather than `test.use({ reducedMotion })`: the fixture did
  // not actually flip `matchMedia` here, which made these assertions vacuous. The
  // explicit call is verified below before anything is asserted.
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("the preference is genuinely applied", async ({ page }) => {
    await page.goto("/");
    expect(
      await page.evaluate(
        () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
    ).toBe(true);
  });

  test("the product remains fully usable with motion removed", async ({
    page,
  }, testInfo) => {
    await syntheticLaunch(page, testInfo);
    await page.goto("/labs/cost-of-debt");

    await page.locator('input[name="monthlyPaymentCents"]').fill("200.00");
    await page.getByTestId("submit-decision").click();

    // Feedback, figures, and charts all arrive without depending on animation.
    await expect(page.getByTestId("result-summary")).toBeVisible();
    await expect(page.getByTestId("scenario-chart").first()).toBeVisible();
    await expect(page.getByTestId("chart-summary").first()).toBeVisible();
  });

  test("no element animates or transitions", async ({ page }, testInfo) => {
    await syntheticLaunch(page, testInfo);
    await page.goto("/labs/build-a-budget");

    // The global reduced-motion rule collapses every duration to ~0.
    const moving = await page.evaluate(() => {
      const offenders: string[] = [];
      // Scope to the application's own DOM: Next's development overlay injects
      // animated controls that are not part of the product.
      const scope = document.querySelectorAll("header *, main *");
      for (const element of Array.from(scope)) {
        const style = getComputedStyle(element);
        const duration = (value: string) =>
          value
            .split(",")
            .some((part) => Number.parseFloat(part) > 0.05);

        if (duration(style.animationDuration) || duration(style.transitionDuration)) {
          offenders.push(element.tagName);
        }
      }
      return offenders;
    });

    expect(moving).toEqual([]);
  });

  test("the concept graph renders statically", async ({ page }, testInfo) => {
    await syntheticLaunch(page, testInfo);
    await page.goto("/finance-brain");
    // Narrow viewports default to the list, so ask for the graph explicitly.
    await page.getByTestId("view-graph").click();

    // The layout is precomputed, so there is no simulation to settle. Positions
    // are identical immediately and a moment later.
    const read = () =>
      page.locator("svg circle").evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("cx")).join("|"),
      );

    const first = await read();
    await page.waitForTimeout(400);
    expect(await read()).toBe(first);
  });
});

test("a learner can complete a lab using only the keyboard", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/labs/cost-of-debt");

  // Reach the payment field by tabbing, not by clicking.
  const payment = page.locator('input[name="monthlyPaymentCents"]');
  for (let presses = 0; presses < 40; presses += 1) {
    if (await payment.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(payment).toBeFocused();

  // `ControlOrMeta` so this selects all on macOS as well as Linux. Plain
  // `Control+A` moves the caret on macOS, which would append rather than
  // replace, produce an invalid amount, and correctly disable Submit.
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("250.00");

  // Tab to Submit and activate with the keyboard.
  const submit = page.getByTestId("submit-decision");
  for (let presses = 0; presses < 10; presses += 1) {
    if (await submit.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(submit).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByTestId("result-summary")).toBeVisible();

  // Reflection, by keyboard.
  const reflection = page.getByTestId("reflection-input");
  await reflection.focus();
  await page.keyboard.type("Paying more shortens it far more than I expected.");

  const save = page.getByTestId("save-reflection");
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Reflection saved")).toBeVisible();

  const complete = page.getByTestId("complete-lab");
  await complete.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("lab-completed")).toBeVisible();
});

test("focus is always visible on interactive elements", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/labs/build-a-budget");

  await page.keyboard.press("Tab");

  const hasVisibleFocus = await page.evaluate(() => {
    const active = document.activeElement;
    if (!active || active === document.body) return false;
    const style = getComputedStyle(active);
    // The global rule sets a 3px outline on :focus-visible.
    return style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2;
  });

  expect(hasVisibleFocus).toBe(true);
});

test("no page overflows horizontally on a narrow viewport", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "mobile only");

  await syntheticLaunch(page, testInfo);

  for (const path of [
    "/",
    "/labs",
    "/progress",
    "/finance-brain",
    "/labs/build-a-budget",
    "/labs/cost-of-debt",
    "/labs/make-your-money-work",
  ]) {
    await page.goto(path);

    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflows, `${path} should not scroll sideways`).toBe(false);
  }
});

test("results stay readable on mobile, including charts", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "mobile only");

  await syntheticLaunch(page, testInfo);
  await page.goto("/labs/cost-of-debt");

  await page.locator('input[name="monthlyPaymentCents"]').fill("200.00");
  await page.getByTestId("submit-decision").click();
  await expect(page.getByTestId("result-summary")).toBeVisible();

  // The chart is inside its own scroll container; the page itself does not move.
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflows).toBe(false);

  // The text equivalent is present regardless of the chart.
  await expect(page.getByTestId("chart-summary").first()).toBeVisible();
});

test("primary touch targets are large enough on mobile", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "mobile only");

  await syntheticLaunch(page, testInfo);
  await page.goto("/labs/cost-of-debt");

  for (const testId of ["submit-decision", "save-reflection", "complete-lab"]) {
    const box = await page.getByTestId(testId).boundingBox();
    expect(box, testId).not.toBeNull();
    expect(box!.height, `${testId} height`).toBeGreaterThanOrEqual(44);
  }
});

test("submission is blocked while a field is invalid", async ({
  page,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await page.goto("/labs/cost-of-debt");

  await page.locator('input[name="monthlyPaymentCents"]').fill("not a number");

  const submit = page.getByTestId("submit-decision");
  await expect(submit).toBeDisabled();

  // The reason is stated in text, next to the field — not signalled by colour.
  await expect(page.getByText("Enter an amount such as 250.00")).toBeVisible();
  await expect(
    page.locator('input[name="monthlyPaymentCents"]'),
  ).toHaveAttribute("aria-invalid", "true");
});
