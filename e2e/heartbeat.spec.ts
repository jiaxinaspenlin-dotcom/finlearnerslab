import { expect, test } from "@playwright/test";

import { syntheticLaunch } from "./support/launch";

/**
 * The session heartbeat.
 *
 * Playwright's clock API fast-forwards time, so a 60-second interval is testable
 * in milliseconds without weakening the interval the product actually ships.
 *
 * The browser never learns anything about Ludwitt here: it posts to FinLearnersLab's own
 * endpoint, and the server decides what — if anything — to report onward.
 */

test("beats once a minute while a learner is in the learning area", async ({
  page,
}, testInfo) => {
  let beats = 0;
  await page.route("**/api/session/heartbeat", async (route) => {
    beats += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.clock.install();
  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);

  expect(beats).toBe(0); // nothing before the first interval elapses

  await page.clock.fastForward("01:05");
  await expect.poll(() => beats).toBe(1);

  await page.clock.fastForward("01:00");
  await expect.poll(() => beats).toBe(2);
});

test("does not beat on the marketing homepage", async ({ page }) => {
  let beats = 0;
  await page.route("**/api/session/heartbeat", async (route) => {
    beats += 1;
    await route.fulfill({ status: 200, body: "{}" });
  });

  await page.clock.install();
  await page.goto("/");
  await page.clock.fastForward("05:00");

  // An open marketing tab is not a learning session.
  expect(beats).toBe(0);
});

test("stops while the tab is hidden and resumes when it returns", async ({
  page,
}, testInfo) => {
  let beats = 0;
  await page.route("**/api/session/heartbeat", async (route) => {
    beats += 1;
    await route.fulfill({ status: 200, body: '{"ok":true}' });
  });

  await page.clock.install();
  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);

  await page.clock.fastForward("01:05");
  await expect.poll(() => beats).toBe(1);

  // Background the tab.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  const beatsWhenHidden = beats;
  await page.clock.fastForward("05:00");
  expect(beats).toBe(beatsWhenHidden);

  // Bring it back: heartbeats resume.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  await page.clock.fastForward("01:05");
  await expect.poll(() => beats).toBeGreaterThan(beatsWhenHidden);
});

test("stops permanently once the server refuses the session", async ({
  page,
}, testInfo) => {
  let beats = 0;
  await page.route("**/api/session/heartbeat", async (route) => {
    beats += 1;
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: "No active session" }),
    });
  });

  await page.clock.install();
  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);

  await page.clock.fastForward("01:05");
  await expect.poll(() => beats).toBe(1);

  // A 401 means the session is gone. Retrying would be noise.
  await page.clock.fastForward("10:00");
  expect(beats).toBe(1);
});

test("runs a single timer even across client navigations", async ({
  page,
}, testInfo) => {
  let beats = 0;
  await page.route("**/api/session/heartbeat", async (route) => {
    beats += 1;
    await route.fulfill({ status: 200, body: '{"ok":true}' });
  });

  await page.clock.install();
  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);

  await page.getByRole("link", { name: "Progress" }).click();
  await expect(page).toHaveURL(/\/progress$/);

  await page.clock.fastForward("01:05");

  // One beat, not one per mounted chrome.
  await expect.poll(() => beats).toBe(1);
});

test("the browser never receives a Ludwitt credential from the heartbeat", async ({
  page,
}, testInfo) => {
  const bodies: string[] = [];
  page.on("response", async (response) => {
    if (response.url().includes("/api/session/heartbeat")) {
      bodies.push(await response.text().catch(() => ""));
    }
  });

  await page.clock.install();
  await syntheticLaunch(page, testInfo);
  await expect(page).toHaveURL(/\/labs$/);

  await page.clock.fastForward("01:05");
  await expect.poll(() => bodies.length).toBeGreaterThan(0);

  const joined = bodies.join("\n");
  expect(joined).not.toContain("Bearer");
  expect(joined).not.toContain("ludwitt.hult");
  expect(joined).not.toContain("api_key");
});
