import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { LABS } from "../src/content/labs";
import { PrismaClient } from "../src/generated/prisma/client";

/**
 * Idempotent content seed.
 *
 * Lab and scenario content is AUTHORED in typed TypeScript under
 * `src/content/labs/` — that is the source of truth. This script upserts it into
 * Postgres by slug so that `Attempt` and `LabProgress` have real foreign keys.
 *
 * Running it repeatedly is safe and is expected on every deploy: rows are matched
 * by slug and updated in place, never duplicated.
 *
 * It seeds CONTENT ONLY. No learner identities, no synthetic users, and no
 * metrics — synthetic learners exist solely in development and test fixtures.
 */

const connectionString =
  process.env["DIRECT_DATABASE_URL"] || process.env["DATABASE_URL"];

if (!connectionString) {
  console.error("Seed failed: DATABASE_URL is not set.");
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

async function main(): Promise<void> {
  let labCount = 0;
  let scenarioCount = 0;

  for (const lab of LABS) {
    const labRow = await prisma.lab.upsert({
      where: { slug: lab.slug },
      create: {
        slug: lab.slug,
        title: lab.title,
        description: lab.shortDescription,
        order: lab.order,
        published: lab.published,
      },
      update: {
        title: lab.title,
        description: lab.shortDescription,
        order: lab.order,
        published: lab.published,
      },
      select: { id: true },
    });
    labCount += 1;

    for (const scenario of lab.scenarios) {
      await prisma.scenario.upsert({
        where: { labId_slug: { labId: labRow.id, slug: scenario.slug } },
        create: {
          labId: labRow.id,
          slug: scenario.slug,
          prompt: scenario.prompt,
          scenarioData: scenario.data as never,
          order: scenario.order,
          required: scenario.required,
        },
        update: {
          prompt: scenario.prompt,
          scenarioData: scenario.data as never,
          order: scenario.order,
          required: scenario.required,
        },
      });
      scenarioCount += 1;
    }
  }

  const [labsInDb, scenariosInDb] = await Promise.all([
    prisma.lab.count(),
    prisma.scenario.count(),
  ]);

  console.log(
    `Seed complete. Upserted ${labCount} labs and ${scenarioCount} scenarios. ` +
      `Database now holds ${labsInDb} labs and ${scenariosInDb} scenarios.`,
  );

  if (labsInDb !== labCount || scenariosInDb !== scenarioCount) {
    console.warn(
      "Note: the database holds rows the authored content no longer defines. " +
        "The seed never deletes; remove them deliberately if that is intended.",
    );
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error("Seed failed:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
