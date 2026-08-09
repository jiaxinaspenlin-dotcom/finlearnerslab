import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { LABS } from "@/content/labs";

import { disconnectTestDb, resetDatabase, testDb } from "../support/db";
import { seedTestContent } from "../support/seed-content";

/**
 * Content seeding.
 *
 * The seed runs on every deploy, so "running it twice is safe" is a property the
 * suite has to hold, not a habit to rely on.
 */

const EXPECTED_LABS = 4;
const EXPECTED_SCENARIOS = LABS.reduce(
  (sum, lab) => sum + lab.scenarios.length,
  0,
);

beforeEach(resetDatabase);
afterAll(disconnectTestDb);

describe("the content seed", () => {
  it("inserts every authored lab and scenario", async () => {
    await seedTestContent();

    expect(await testDb.lab.count()).toBe(EXPECTED_LABS);
    expect(await testDb.scenario.count()).toBe(EXPECTED_SCENARIOS);
  });

  it("is idempotent — running it repeatedly duplicates nothing", async () => {
    await seedTestContent();
    await seedTestContent();
    await seedTestContent();

    expect(await testDb.lab.count()).toBe(EXPECTED_LABS);
    expect(await testDb.scenario.count()).toBe(EXPECTED_SCENARIOS);
  });

  it("preserves lab identity across re-seeds, so foreign keys stay valid", async () => {
    await seedTestContent();
    const before = await testDb.lab.findMany({
      select: { id: true, slug: true },
      orderBy: { order: "asc" },
    });

    await seedTestContent();
    const after = await testDb.lab.findMany({
      select: { id: true, slug: true },
      orderBy: { order: "asc" },
    });

    expect(after).toEqual(before);
  });

  it("seeds labs in the authored order, all published", async () => {
    await seedTestContent();

    const labs = await testDb.lab.findMany({
      orderBy: { order: "asc" },
      select: { slug: true, order: true, published: true },
    });

    expect(labs).toEqual([
      { slug: "build-a-budget", order: 1, published: true },
      { slug: "build-your-safety-net", order: 2, published: true },
      { slug: "cost-of-debt", order: 3, published: true },
      { slug: "make-your-money-work", order: 4, published: true },
    ]);
  });

  it("gives every lab at least one required scenario", async () => {
    await seedTestContent();

    const labs = await testDb.lab.findMany({
      select: { slug: true, scenarios: { select: { required: true } } },
    });

    for (const lab of labs) {
      expect(
        lab.scenarios.some((scenario) => scenario.required),
        `${lab.slug} needs a required scenario`,
      ).toBe(true);
    }
  });

  it("seeds content only — no learners, sessions, or attempts", async () => {
    await seedTestContent();

    expect(await testDb.user.count()).toBe(0);
    expect(await testDb.ludwittIdentity.count()).toBe(0);
    expect(await testDb.learningSession.count()).toBe(0);
    expect(await testDb.attempt.count()).toBe(0);
    expect(await testDb.reflection.count()).toBe(0);
    expect(await testDb.ludwittEventRecord.count()).toBe(0);
  });

  it("stores scenario data that matches the authored content", async () => {
    await seedTestContent();

    const scenario = await testDb.scenario.findFirstOrThrow({
      where: { slug: "repayment-plan" },
    });
    const authored = LABS.find((lab) => lab.slug === "cost-of-debt")!
      .scenarios[0]!;

    expect(scenario.scenarioData).toEqual(authored.data);
    expect(scenario.required).toBe(true);
  });
});
