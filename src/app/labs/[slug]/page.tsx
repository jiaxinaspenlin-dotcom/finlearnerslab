import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { LabCloseout } from "@/components/LabCloseout";
import { LearnerChrome } from "@/components/LearnerChrome";
import { ScenarioWorkbench } from "@/components/ScenarioWorkbench";
import { Disclaimer, Eyebrow, Pill } from "@/components/ui/primitives";
import { PUBLISHED_LABS, getPublishedLab } from "@/content/labs";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";
import { prisma } from "@/lib/db";
import { buildFormSpec } from "@/lib/learning/scenario-form";
import { openLab } from "@/lib/learning/service";
import { getCurrentSession } from "@/lib/session/session";

/**
 * A lab: the full learning loop on one page.
 *
 * Concept, then experiments, then reflection and completion — in that order,
 * because the order is the pedagogy. The concept section is deliberately short;
 * the experiment is where the learning happens.
 *
 * Opening this page IS the genuine start of a lab, so it calls `openLab`, which
 * sends `lesson_started` at most once per session per lab. A refresh re-renders
 * and does not re-send.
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

  // A malformed or unknown slug is a 404, never a server error.
  const lab = getPublishedLab(slug);
  if (!lab) notFound();

  const session = await getCurrentSession();
  if (!session) redirect("/launch/error");

  await openLab(session, lab.slug);

  const labRow = await prisma.lab.findUnique({
    where: { slug: lab.slug },
    select: { id: true, scenarios: { select: { id: true, slug: true } } },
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
  const attemptsFor = (scenarioSlug: string) =>
    attemptsByScenarioId.get(scenarioIdBySlug.get(scenarioSlug) ?? "") ?? 0;

  const requiredScenarios = lab.scenarios.filter((scenario) => scenario.required);
  const requiredDone = requiredScenarios.filter(
    (scenario) => attemptsFor(scenario.slug) > 0,
  ).length;
  const isComplete = progress?.completedAt != null;

  const nextLab =
    PUBLISHED_LABS.find((candidate) => candidate.order === lab.order + 1) ?? null;

  return (
    <LearnerChrome current="labs">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-5 py-10 sm:px-6">
        <nav aria-label="Breadcrumb">
          <Link
            href="/labs"
            className="inline-flex min-h-11 items-center text-sm text-accent underline"
          >
            ← All labs
          </Link>
        </nav>

        {/* ------------------------------------------------------- Lab header */}
        <header className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Eyebrow>Lab {String(lab.order).padStart(2, "0")}</Eyebrow>
            <Pill tone={isComplete ? "positive" : requiredDone > 0 ? "caution" : "neutral"}>
              {isComplete
                ? "Completed"
                : requiredDone > 0
                  ? "In progress"
                  : "Not started"}
            </Pill>
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {lab.title}
          </h1>
          <p className="text-lg text-ink-muted">{lab.shortDescription}</p>

          <p
            className="tabular-figure text-sm text-ink-subtle"
            data-testid="lab-progress"
          >
            {requiredDone} of {requiredScenarios.length} experiments submitted ·{" "}
            {lab.concept.points.length} concepts · reflection to finish
          </p>

          <section
            aria-labelledby="objectives-heading"
            className="rounded-xl border border-border-subtle bg-surface p-5"
          >
            <h2
              id="objectives-heading"
              className="text-base font-semibold text-ink"
            >
              What you will come away understanding
            </h2>
            <ul className="mt-3 flex flex-col gap-1.5 text-ink-muted">
              {lab.objectives.map((objective) => (
                <li key={objective} className="flex gap-2">
                  <span aria-hidden="true" className="text-ink-subtle">
                    ·
                  </span>
                  {objective}
                </li>
              ))}
            </ul>
          </section>
        </header>

        {/* ---------------------------------------------------------- Concept */}
        <section aria-labelledby="concept-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Eyebrow>The idea</Eyebrow>
            <h2
              id="concept-heading"
              className="text-2xl font-semibold tracking-tight text-ink"
            >
              Before you decide
            </h2>
          </div>

          <p className="text-lg text-ink-muted">{lab.concept.summary}</p>

          <dl className="grid gap-3 sm:grid-cols-2">
            {lab.concept.points.map((point) => (
              <div
                key={point.title}
                className="rounded-xl border border-border-subtle bg-surface p-4"
              >
                <dt className="font-medium text-ink">{point.title}</dt>
                <dd className="mt-1.5 text-sm text-ink-muted">{point.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ------------------------------------------------------- Experiments */}
        <section aria-labelledby="scenarios-heading" className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Eyebrow>Experiments</Eyebrow>
            <h2
              id="scenarios-heading"
              className="text-2xl font-semibold tracking-tight text-ink"
            >
              Make a decision
            </h2>
          </div>

          {lab.scenarios.map((scenario, index) => (
            <ScenarioWorkbench
              key={scenario.slug}
              labSlug={lab.slug}
              scenarioSlug={scenario.slug}
              index={index + 1}
              total={lab.scenarios.length}
              title={scenario.title}
              prompt={scenario.prompt}
              spec={buildFormSpec(scenario)}
              initialAttemptCount={attemptsFor(scenario.slug)}
            />
          ))}
        </section>

        <LabCloseout
          labSlug={lab.slug}
          reflectionPrompt={lab.reflectionPrompt}
          initialReflection={reflection?.response ?? ""}
          initiallyCompleted={isComplete}
          conceptCount={lab.concept.points.length}
          requiredScenarioCount={requiredScenarios.length}
          nextLab={nextLab ? { slug: nextLab.slug, title: nextLab.title } : null}
        />

        <footer className="mt-auto border-t border-border-subtle pt-6">
          <Disclaimer text={EDUCATIONAL_DISCLAIMER} variant="footer" />
        </footer>
      </main>
    </LearnerChrome>
  );
}
