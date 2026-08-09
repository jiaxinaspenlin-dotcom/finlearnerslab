import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LearnerChrome } from "@/components/LearnerChrome";
import { Card, Disclaimer, Eyebrow, Pill } from "@/components/ui/primitives";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";
import { getLearnerProgress, type LabStatus } from "@/lib/learning/progress";
import { getCurrentSession } from "@/lib/session/session";

/**
 * The learner dashboard.
 *
 * Everything here describes THIS learner's own completion. There is no ranking,
 * no score, no percentile, and no comparison with anyone else — by design, not by
 * omission.
 */

export const metadata: Metadata = {
  title: "Labs",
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

export default async function LabsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/launch/error");

  const progress = await getLearnerProgress(session.userId);
  const current = progress.labs.find(
    (lab) => lab.slug === progress.currentLabSlug,
  );

  return (
    <LearnerChrome current="labs">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-10 px-5 py-10 sm:px-6">
        <header className="flex flex-col gap-3">
          <Eyebrow>Your labs</Eyebrow>
          <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Financial experiments for real life.
          </h1>
          <p className="text-ink-muted">
            Signed in from Ludwitt/Hult as{" "}
            <span className="font-medium text-ink">{session.email}</span>.
          </p>
        </header>

        {/* -------------------------------------------------- Continue section */}
        <Card className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-col gap-2">
            <Eyebrow>Where you are</Eyebrow>
            <p className="text-lg text-ink" data-testid="progress-summary">
              You have completed {progress.totals.completed} of{" "}
              {progress.totals.available} labs (
              {progress.totals.completionPercent}%), started{" "}
              {progress.totals.started}, and submitted{" "}
              {progress.totals.scenariosAttempted}{" "}
              {progress.totals.scenariosAttempted === 1 ? "decision" : "decisions"}.
            </p>
          </div>

          <CompletionMeter percent={progress.totals.completionPercent} />

          {current ? (
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/labs/${current.slug}`}
                className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 font-medium text-accent-on hover:bg-accent-hover"
                data-testid="continue-learning"
              >
                {current.status === "in_progress" ? "Continue" : "Start"}:{" "}
                {current.title}
              </Link>
              <Link
                href="/finance-brain"
                className="inline-flex min-h-11 items-center rounded-lg border border-border-strong px-5 py-2.5 font-medium text-ink hover:bg-surface-sunken"
              >
                Explore Finance Brain
              </Link>
            </div>
          ) : (
            <p className="text-ink-muted">
              You have completed every lab. Revisit any of them below — every
              attempt you made is kept.
            </p>
          )}
        </Card>

        {/* ------------------------------------------------------- The four labs */}
        <section aria-labelledby="labs-heading" className="flex flex-col gap-4">
          <h2
            id="labs-heading"
            className="text-2xl font-semibold tracking-tight text-ink"
          >
            The four labs
          </h2>

          <ol className="flex flex-col gap-4">
            {progress.labs.map((lab) => (
              <Card
                as="li"
                key={lab.slug}
                className="flex flex-col gap-3 p-5"
                testId={`lab-card-${lab.slug}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="text-lg font-semibold text-ink">
                    <Link href={`/labs/${lab.slug}`} className="underline">
                      {lab.title}
                    </Link>
                  </h3>
                  <Pill
                    tone={STATUS_TONE[lab.status]}
                    testId={`lab-status-${lab.slug}`}
                  >
                    {STATUS_LABEL[lab.status]}
                  </Pill>
                </div>

                <p className="text-ink-muted">{lab.shortDescription}</p>

                <p className="tabular-figure text-sm text-ink-subtle">
                  {STATUS_LABEL[lab.status]} · {lab.requiredScenariosAttempted} of{" "}
                  {lab.requiredScenariosTotal} experiments submitted
                  {lab.totalAttempts > 0
                    ? ` · ${lab.totalAttempts} ${lab.totalAttempts === 1 ? "attempt" : "attempts"}`
                    : ""}
                  {lab.hasReflection ? " · reflection saved" : ""}
                </p>

                <p>
                  <Link
                    href={`/labs/${lab.slug}`}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline"
                  >
                    {lab.status === "completed"
                      ? "Revisit this lab"
                      : lab.status === "in_progress"
                        ? "Continue this lab"
                        : "Start this lab"}
                  </Link>
                </p>
              </Card>
            ))}
          </ol>
        </section>

        {progress.recentActivity.length > 0 ? (
          <section aria-labelledby="activity-heading" className="flex flex-col gap-3">
            <h2
              id="activity-heading"
              className="text-2xl font-semibold tracking-tight text-ink"
            >
              Recent activity
            </h2>
            <ul className="flex flex-col gap-1 text-sm text-ink-muted">
              {progress.recentActivity.slice(0, 6).map((entry, index) => (
                <li key={`${entry.activityType}-${index}`}>
                  {entry.activityType.replaceAll("_", " ")}
                  {entry.labSlug ? ` — ${entry.labSlug}` : ""}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <footer className="mt-auto border-t border-border-subtle pt-6">
          <Disclaimer text={EDUCATIONAL_DISCLAIMER} variant="footer" />
        </footer>
      </main>
    </LearnerChrome>
  );
}

/**
 * A completion meter for the learner's own progress.
 *
 * A native `<progress>` element, so assistive technology announces it correctly,
 * and the percentage is written out beside it. No animation — the value is a
 * fact, not an event.
 */
export function CompletionMeter({ percent }: { percent: number }) {
  return (
    <div className="flex items-center gap-3">
      <progress
        value={percent}
        max={100}
        className="h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-surface-sunken [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:bg-accent"
      >
        {percent}%
      </progress>
      <span className="tabular-figure shrink-0 text-sm text-ink-muted">
        {percent}%
      </span>
    </div>
  );
}
