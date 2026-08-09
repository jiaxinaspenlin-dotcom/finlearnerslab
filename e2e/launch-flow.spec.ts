import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { syntheticLaunch } from "./support/launch";

/**
 * The Ludwitt launch journey, end to end, through a real server.
 *
 * Driven by the development-only synthetic launcher, which redirects into the
 * SAME `/launch` route a genuine platform launch uses — so this exercises the
 * real verification, session creation, and cookie handling rather than a
 * test-only shortcut.
 *
 * The platform API itself is never contacted: event delivery fails harmlessly
 * against the unreachable sandbox host, which is itself worth proving — a
 * platform outage must not break the learner's flow.
 */

test("a synthetic launch establishes a learning session", async ({ page }, testInfo) => {
  await syntheticLaunch(page, testInfo);

  await expect(page).toHaveURL(/\/labs$/);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Financial experiments for real life.",
    }),
  ).toBeVisible();

  // Proof the session was resolved server-side, not merely that a cookie exists:
  // this line is rendered from a learner-scoped database query.
  await expect(page.getByTestId("progress-summary")).toContainText(
    /completed 0 of 4 labs/,
  );
});

test("the session cookie is httpOnly and unreadable from JavaScript", async ({
  page,
  context,
}, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);

  const cookie = (await context.cookies()).find((c) => c.name === "finlearnerslab_session");

  expect(cookie).toBeDefined();
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");

  // The definitive check: script cannot see it.
  expect(await page.evaluate(() => document.cookie)).not.toContain("finlearnerslab_session");
});

test("the sandbox is visibly labelled", async ({ page }, testInfo) => {
  await syntheticLaunch(page, testInfo);

  await expect(page.getByTestId("sandbox-badge")).toBeVisible();
  await expect(page.getByTestId("sandbox-badge")).toHaveText(/Ludwitt Sandbox/);
});

test("visiting /labs without a session shows the safe launch message", async ({
  page,
}) => {
  await page.goto("/labs");

  await expect(page).toHaveURL(/\/launch\/error$/);
  // Stage 5: the page now offers the real way in — OAuth sign-in.
  await expect(
    page.getByRole("heading", { name: "Sign in to continue" }),
  ).toBeVisible();
  await expect(page.getByTestId("sign-in-with-ludwitt")).toBeVisible();
});

test("an invalid launch token reveals nothing about why it failed", async ({
  page,
}) => {
  await page.goto("/launch?token=not-a-real-token");

  await expect(page).toHaveURL(/\/launch\/error$/);

  const body = (await page.textContent("body")) ?? "";
  for (const leak of [
    "signature",
    "JWS",
    "JWT",
    "secret",
    "algorithm",
    "expired",
    "app_id",
  ]) {
    expect(body.toLowerCase()).not.toContain(leak.toLowerCase());
  }
});

test("the launch error page has no accessibility violations", async ({ page }) => {
  await page.goto("/launch/error");

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  expect(results.violations).toEqual([]);
});

test("the labs page has no accessibility violations", async ({ page }, testInfo) => {
  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  expect(results.violations).toEqual([]);
});

test("no Ludwitt credential reaches the browser", async ({ page }, testInfo) => {
  const scripts: string[] = [];

  page.on("response", async (response) => {
    const type = response.headers()["content-type"] ?? "";
    if (type.includes("javascript")) {
      scripts.push(await response.text().catch(() => ""));
    }
  });

  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);
  await page.waitForLoadState("networkidle");

  const delivered = scripts.join("\n");
  const html = await page.content();

  for (const secret of [
    "LUDWITT_API_KEY",
    "LUDWITT_JWT_SECRET",
    "dev-sandbox-api-key",
  ]) {
    expect(delivered).not.toContain(secret);
    expect(html).not.toContain(secret);
  }
});
