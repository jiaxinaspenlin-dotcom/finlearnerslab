import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LearnerChrome } from "@/components/LearnerChrome";
import { CompletionMeter } from "@/app/labs/page";
import { Card, Disclaimer, Eyebrow, Figure, Pill } from "@/components/ui/primitives";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";
import { getLearnerProgress, type LabStatus } from "@/lib/learning/progress";
import { getCurrentSession } from "@/lib/session/session";

/**
 * The learner's own progress.
 *
 * Personal completion only. No cohort, no leaderboard, no percentile, no streak —
 * a streak would add pressure without adding understanding, and the data model
 * deliberately does not support one.
 */

export const metadata: Metadata = {
  title: "Progress",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<LabStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
};

const STATUS_TONE = {
  not_started: "neutral",
  in_progress: "caution",
  completed: "positive",
} as const;

const ACTIVITY_LABEL: Record<string, string> = {
  lab_opened: "Opened a lab",
  concept_viewed: "Read a concept",
  scenario_opened: "Opened an experiment",
  option_selected: "Chose an option",
  decision_submitted: "Submitted a decision",
  feedback_viewed: "Read the result",
  scenario_retried: "Tried a different approach",
  reflection_submitted: "Saved a reflection",
  lab_completed: "Completed a lab",
  finance_brain_opened: "Opened Finance Brain",
  concept_opened: "Opened a concept",
  relationship_viewed: "Followed a connection",
};

export default async function ProgressPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/launch/error");

  const progress = await getLearnerProgress(session.userId);

  return (
    <LearnerChrome current="progress">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-10 px-5 py-10 sm:px-6">
        <header className="flex flex-col gap-3">
          <Eyebrow>Progress</Eyebrow>
          <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Your own record
          </h1>
          <p className="max-w-2xl text-ink-muted">
            This page describes what you have done. FinLearnersLab does not rank learners,
            compare you with anyone, or score your financial decisions.
          </p>
        </header>

        <Card className="flex flex-col gap-4 p-5 sm:p-6">
          <p className="text-lg text-ink" data-testid="progress-summary">
            You have completed {progress.totals.completed} of{" "}
            {progress.totals.available} labs ({progress.totals.completionPercent}%),
            started {progress.totals.started}, and submitted{" "}
            {progress.totals.scenariosAttempted}{" "}
            {progress.totals.scenariosAttempted === 1 ? "decision" : "decisions"}.
          </p>

          <CompletionMeter percent={progress.totals.completionPercent} />

          <dl className="grid gap-3 sm:grid-cols-3">
            <Figure
              label="Labs completed"
              value={`${progress.totals.completed} of ${progress.totals.available}`}
              emphasis
            />
            <Figure
              label="Labs started"
              value={String(progress.totals.started)}
              emphasis
            />
            <Figure
              label="Decisions submitted"
              value={String(progress.totals.scenariosAttempted)}
              emphasis
            />
          </dl>
        </Card>

        <section aria-labelledby="per-lab-heading" className="flex flex-col gap-4">
          <h2
            id="per-lab-heading"
            className="text-2xl font-semibold tracking-tight text-ink"
          >
            Lab by lab
          </h2>

          <ol className="flex flex-col gap-3">
            {progress.labs.map((lab) => (
              <Card as="li" key={lab.slug} className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-semibold text-ink">
                    <Link href={`/labs/${lab.slug}`} className="underline">
                      {lab.title}
                    </Link>
                  </h3>
                  <Pill tone={STATUS_TONE[lab.status]}>
                    {STATUS_LABEL[lab.status]}
                  </Pill>
                </div>
                <p className="tabular-figure text-sm text-ink-subtle">
                  {lab.requiredScenariosAttempted} of {lab.requiredScenariosTotal}{" "}
                  experiments submitted · {lab.totalAttempts}{" "}
                  {lab.totalAttempts === 1 ? "attempt" : "attempts"} ·{" "}
                  {lab.hasReflection ? "reflection saved" : "no reflection yet"}
                </p>
              </Card>
            ))}
          </ol>
        </section>

        <section aria-labelledby="activity-heading" className="flex flex-col gap-3">
          <h2
            id="activity-heading"
            className="text-2xl font-semibold tracking-tight text-ink"
          >
            Recent learning activity
          </h2>

          {progress.recentActivity.length === 0 ? (
            <p className="text-ink-muted">
              Nothing yet. Activity appears here once you open a lab.
            </p>
          ) : (
            <ol className="flex flex-col gap-2" data-testid="recent-activity">
              {progress.recentActivity.map((entry, index) => (
                <li
                  key={`${entry.activityType}-${index}`}
                  className="flex flex-wrap items-baseline gap-x-2 border-b border-border-subtle pb-2 text-sm"
                >
                  <span className="text-ink">
                    {ACTIVITY_LABEL[entry.activityType] ??
                      entry.activityType.replaceAll("_", " ")}
                  </span>
                  {entry.labSlug ? (
                    <span className="text-ink-subtle">— {entry.labSlug}</span>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>

        <footer className="mt-auto border-t border-border-subtle pt-6">
          <Disclaimer text={EDUCATIONAL_DISCLAIMER} variant="footer" />
        </footer>
      </main>
    </LearnerChrome>
  );
}
