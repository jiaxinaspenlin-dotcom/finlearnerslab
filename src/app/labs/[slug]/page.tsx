import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { LabCloseout } from "@/components/LabCloseout";
import { ScenarioWorkbench } from "@/components/ScenarioWorkbench";
import { getPublishedLab } from "@/content/labs";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";
import { prisma } from "@/lib/db";
import { openLab } from "@/lib/learning/service";
import { buildFormSpec } from "@/lib/learning/scenario-form";
import { getCurrentSession } from "@/lib/session/session";

/**
 * A lab.
 *
 * Minimal by design — Stage 3 builds the polished workbench on top of exactly
 * this server contract. What matters here is that the full learning loop works
 * end to end: concept → scenario → decision → feedback → retry → reflection →
 * completion, with the platform events fired at the right transitions.
 *
 * Opening the page IS the genuine start of a lab, so it calls `openLab`, which
 * sends `lesson_started` at most once per session per lab. A refresh re-renders
 * but does not re-send.
 */

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const lab = getPublishedLab(slug);

  return {
    title: lab?.title ?? "Lab",
    robots: { index: false, follow: false },
  };
}

export default async function LabPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const lab = getPublishedLab(slug);
  if (!lab) notFound();

  const session = await getCurrentSession();
  if (!session) redirect("/launch/error");

  // Genuine start of the lab. Idempotent per session.
  await openLab(session, lab.slug);

  const labRow = await prisma.lab.findUnique({
    where: { slug: lab.slug },
    select: {
      id: true,
      scenarios: { select: { id: true, slug: true } },
    },
  });

  const [attempts, reflection, progress] = await Promise.all([
    labRow
      ? prisma.attempt.findMany({
          where: {
            userId: session.userId,
            scenarioId: { in: labRow.scenarios.map((scenario) => scenario.id) },
          },
          select: { scenarioId: true },
        })
      : Promise.resolve([]),
    labRow
      ? prisma.reflection.findUnique({
          where: { userId_labId: { userId: session.userId, labId: labRow.id } },
          select: { response: true },
        })
      : Promise.resolve(null),
    labRow
      ? prisma.labProgress.findUnique({
          where: { userId_labId: { userId: session.userId, labId: labRow.id } },
          select: { completedAt: true },
        })
      : Promise.resolve(null),
  ]);

  const attemptsByScenarioId = new Map<string, number>();
  for (const attempt of attempts) {
    attemptsByScenarioId.set(
      attempt.scenarioId,
      (attemptsByScenarioId.get(attempt.scenarioId) ?? 0) + 1,
    );
  }
  const scenarioIdBySlug = new Map(
    (labRow?.scenarios ?? []).map((scenario) => [scenario.slug, scenario.id]),
  );

  const requiredTotal = lab.scenarios.filter((scenario) => scenario.required).length;
  const requiredDone = lab.scenarios.filter(
    (scenario) =>
      scenario.required &&
      (attemptsByScenarioId.get(scenarioIdBySlug.get(scenario.slug) ?? "") ?? 0) > 0,
  ).length;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-12">
      <nav aria-label="Breadcrumb">
        <Link href="/labs" className="text-sm text-accent underline">
          ← All labs
        </Link>
      </nav>

      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight text-ink">
          {lab.title}
        </h1>
        <p className="text-lg text-ink-muted">{lab.shortDescription}</p>
        <p
          className="finlab-figure text-sm text-ink-subtle"
          data-testid="lab-progress"
        >
          {requiredDone} of {requiredTotal} required scenarios submitted
          {progress?.completedAt ? " · complete" : ""}
        </p>
      </header>

      <section aria-labelledby="objectives-heading">
        <h2 id="objectives-heading" className="text-xl font-semibold text-ink">
          What you will come away understanding
        </h2>
        <ul className="mt-3 list-disc pl-5 text-ink-muted">
          {lab.objectives.map((objective) => (
            <li key={objective}>{objective}</li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="concept-heading"
        className="rounded-lg border border-border-subtle bg-surface p-6"
      >
        <h2 id="concept-heading" className="text-xl font-semibold text-ink">
          The idea
        </h2>
        <p className="mt-2 text-ink-muted">{lab.concept.summary}</p>

        <dl className="mt-4 flex flex-col gap-4">
          {lab.concept.points.map((point) => (
            <div key={point.title}>
              <dt className="font-medium text-ink">{point.title}</dt>
              <dd className="text-ink-muted">{point.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="scenarios-heading" className="flex flex-col gap-6">
        <h2 id="scenarios-heading" className="text-xl font-semibold text-ink">
          Experiments
        </h2>

        {lab.scenarios.map((scenario) => (
          <ScenarioWorkbench
            key={scenario.slug}
            labSlug={lab.slug}
            scenarioSlug={scenario.slug}
            title={scenario.title}
            prompt={scenario.prompt}
            spec={buildFormSpec(scenario)}
            initialAttemptCount={
              attemptsByScenarioId.get(scenarioIdBySlug.get(scenario.slug) ?? "") ?? 0
            }
          />
        ))}
      </section>

      <LabCloseout
        labSlug={lab.slug}
        reflectionPrompt={lab.reflectionPrompt}
        initialReflection={reflection?.response ?? ""}
        initiallyCompleted={progress?.completedAt !== null && progress?.completedAt !== undefined}
      />

      <footer className="mt-auto border-t border-border-subtle pt-6">
        <p className="text-sm text-ink-subtle">{EDUCATIONAL_DISCLAIMER}</p>
      </footer>
    </main>
  );
}
