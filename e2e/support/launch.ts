import type { Page, TestInfo } from "@playwright/test";

/**
 * Performs a synthetic Ludwitt launch as a learner unique to this worker.
 *
 * Why the per-worker learner matters: a launch within the 30-minute resume
 * window continues the same learning session and rotates its cookie token,
 * because only the token's hash is stored and the previous value is
 * unrecoverable. Two browser contexts launching as the SAME learner therefore
 * invalidate each other's cookies.
 *
 * In a real browser that is harmless — a relaunch replaces the cookie in the one
 * cookie jar the tabs share. It only bites across independent contexts, which is
 * exactly what parallel Playwright workers are. Giving each worker its own
 * learner models reality (different people) instead of papering over it by
 * serialising the suite.
 *
 * `parallelIndex` is unique among concurrently running workers, which is the
 * only uniqueness required.
 */
export async function syntheticLaunch(
  page: Page,
  testInfo: TestInfo,
): Promise<void> {
  await page.goto(`/api/dev/launch?learner=w${testInfo.parallelIndex}`);
}
