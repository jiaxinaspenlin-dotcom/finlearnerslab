import { LABS } from "../../src/content/labs";

import { testDb } from "./db";

/**
 * Seeds authored content into the test database.
 *
 * Mirrors `prisma/seed.ts` rather than importing it, because that script owns a
 * connection and calls `process.exit` on failure — behaviour a test suite must
 * not inherit. The two are kept in step by `tests/integration/seed.test.ts`,
 * which asserts the row counts the real seed produces.
 *
 * Content only. Learners, sessions, and attempts are created by the tests that
 * need them.
 */
export async function seedTestContent(): Promise<void> {
  for (const lab of LABS) {
    const labRow = await testDb.lab.upsert({
      where: { slug: lab.slug },
      create: {
        slug: lab.slug,
        title: lab.title,
        description: lab.shortDescription,
        order: lab.order,
        published: lab.published,
      },
      update: {},
      select: { id: true },
    });

    for (const scenario of lab.scenarios) {
      await testDb.scenario.upsert({
        where: { labId_slug: { labId: labRow.id, slug: scenario.slug } },
        create: {
          labId: labRow.id,
          slug: scenario.slug,
          prompt: scenario.prompt,
          scenarioData: scenario.data as never,
          order: scenario.order,
          required: scenario.required,
        },
        update: {},
      });
    }
  }
}
