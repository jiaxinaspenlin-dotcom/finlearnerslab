import { randomUUID } from "node:crypto";

import type { Page, TestInfo } from "@playwright/test";

/**
 * Performs a synthetic Ludwitt launch as a learner unique to this test run.
 *
 * Two reasons the learner must be fresh every time:
 *
 *  1. Learning progress PERSISTS. A learner who completed Lab 01 in a previous
 *     run still has it completed, so a test asserting "0 of 4 completed" would
 *     pass once and fail forever after. Sharing a learner across runs makes the
 *     suite depend on its own history.
 *  2. A launch within the 30-minute resume window continues the same session and
 *     rotates its cookie token, because only the token's hash is stored. Two
 *     browser contexts launching as the same learner therefore invalidate each
 *     other's cookies — harmless in one real browser, but parallel Playwright
 *     workers are independent contexts.
 *
 * A random label models what is actually true — these are different people —
 * rather than papering over shared state by serialising the suite.
 *
 * The label must satisfy the dev launcher's `[a-z0-9-]{1,16}` pattern.
 */
export async function syntheticLaunch(
  page: Page,
  _testInfo: TestInfo,
): Promise<void> {
  const learner = randomUUID().replace(/-/g, "").slice(0, 16);
  await page.goto(`/api/dev/launch?learner=${learner}`);
}
