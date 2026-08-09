import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SandboxBadge } from "@/components/SandboxBadge";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";
import { getLearnerProgress } from "@/lib/learning/progress";
import { getCurrentSession } from "@/lib/session/session";

/**
 * The learner's lab index and progress.
 *
 * Everything shown describes THIS learner's own completion. There is no ranking,
 * no score, and no comparison with anyone else — by design, not by omission.
 */

export const metadata: Metadata = {
  title: "Labs",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const STATUS_LABEL = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
} as const;

export default async function LabsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/launch/error");

  const progress = await getLearnerProgress(session.userId);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-12">
      <header className="flex flex-col items-start gap-3">
        <SandboxBadge />
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Your labs</h1>
        <p className="text-ink-muted">
          Signed in from Ludwitt/Hult as{" "}
          <span className="font-medium text-ink">{session.email}</span>.
        </p>
      </header>

      <section
        aria-labelledby="progress-heading"
        className="rounded-lg border border-border-subtle bg-surface p-6"
      >
        <h2 id="progress-heading" className="text-xl font-semibold text-ink">
          Progress
        </h2>
        <p className="mt-2 text-ink-muted" data-testid="progress-summary">
          You have completed {progress.totals.completed} of{" "}
          {progress.totals.available} labs ({progress.totals.completionPercent}%),
          started {progress.totals.started}, and submitted{" "}
          {progress.totals.scenariosAttempted}{" "}
          {progress.totals.scenariosAttempted === 1 ? "decision" : "decisions"}.
        </p>

        {progress.currentLabSlug ? (
          <p className="mt-4">
            <Link
              href={`/labs/${progress.currentLabSlug}`}
              className="inline-flex rounded-md bg-accent px-4 py-2 font-medium text-accent-on hover:bg-accent-hover"
              data-testid="continue-learning"
            >
              Continue learning
            </Link>
          </p>
        ) : null}
      </section>

      <section aria-labelledby="labs-heading" className="flex flex-col gap-4">
        <h2 id="labs-heading" className="text-xl font-semibold text-ink">
          The four labs
        </h2>

        <ol className="flex flex-col gap-4">
          {progress.labs.map((lab) => (
            <li
              key={lab.slug}
              className="rounded-lg border border-border-subtle bg-surface p-5"
              data-testid={`lab-card-${lab.slug}`}
            >
              <h3 className="text-lg font-semibold text-ink">
                <Link href={`/labs/${lab.slug}`} className="underline">
                  {lab.title}
                </Link>
              </h3>
              <p className="mt-1 text-ink-muted">{lab.shortDescription}</p>
              <p className="finlab-figure mt-3 text-sm text-ink-subtle">
                {/* Status is stated in words, never by colour alone. */}
                {STATUS_LABEL[lab.status]} · {lab.requiredScenariosAttempted} of{" "}
                {lab.requiredScenariosTotal} required scenarios submitted
                {lab.hasReflection ? " · reflection saved" : ""}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {progress.recentActivity.length > 0 ? (
        <section aria-labelledby="activity-heading">
          <h2 id="activity-heading" className="text-xl font-semibold text-ink">
            Recent activity
          </h2>
          <ul className="mt-3 flex flex-col gap-1 text-sm text-ink-muted">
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
        <p className="text-sm text-ink-subtle">{EDUCATIONAL_DISCLAIMER}</p>
      </footer>
    </main>
  );
}
