import Link from "next/link";

import { Card, Disclaimer, Eyebrow, Pill } from "@/components/ui/primitives";
import { PUBLISHED_LABS } from "@/content/labs";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";
import { getLearnerProgress, type LabStatus } from "@/lib/learning/progress";
import { getCurrentSession } from "@/lib/session/session";

/**
 * The FinLearnersLab homepage.
 *
 * Serves two audiences at once: a learner arriving with a live Ludwitt session,
 * who should be one click from where they left off; and a visitor who reached
 * FinLearnersLab directly, who should understand what it is and that learning access
 * begins through Ludwitt/Hult.
 *
 * No heartbeat here — an open marketing tab is not a learning session.
 */

export const dynamic = "force-dynamic";

const LOOP = [
  { step: "Learn", detail: "A short, concrete explanation of one idea." },
  { step: "Decide", detail: "Commit to a choice inside a realistic situation." },
  { step: "See the result", detail: "Deterministic figures, computed the same way every time." },
  { step: "Understand why", detail: "What your choice traded away, and what it cost." },
  { step: "Try again", detail: "Change one thing. Every attempt is kept." },
  { step: "Reflect", detail: "A private note, in your own words." },
] as const;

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

export default async function HomePage() {
  const session = await getCurrentSession();
  const progress = session ? await getLearnerProgress(session.userId) : null;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-16 px-5 py-12 sm:px-6 sm:py-16">
      {/* ---------------------------------------------------------------- Hero */}
      <header className="flex flex-col gap-6">
        <Eyebrow>Hult · Ludwitt learning</Eyebrow>

        <div className="flex flex-col gap-4">
          <h1 className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
            FinLearnersLab
          </h1>
          <p className="text-xl text-ink sm:text-2xl">
            Financial experiments for real life.
          </p>
          <p className="max-w-2xl text-lg text-ink-muted">
            Learn personal finance by testing decisions, seeing the consequences,
            and understanding the tradeoffs. Four labs, built around situations you
            actually meet — a month of pay to allocate, a repair you did not plan
            for, a balance carrying interest, and money with time to grow.
          </p>
        </div>

        {progress ? (
          <div className="flex flex-col gap-3">
            <p className="text-ink-muted" data-testid="home-progress">
              You have completed {progress.totals.completed} of{" "}
              {progress.totals.available} labs.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href={
                  progress.currentLabSlug
                    ? `/labs/${progress.currentLabSlug}`
                    : "/labs"
                }
                className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 font-medium text-accent-on hover:bg-accent-hover"
                data-testid="continue-learning"
              >
                Continue learning
              </Link>
              <Link
                href="/labs"
                className="inline-flex min-h-11 items-center rounded-lg border border-border-strong px-5 py-2.5 font-medium text-ink hover:bg-surface-sunken"
              >
                All labs
              </Link>
            </div>
          </div>
        ) : (
          <Card className="max-w-2xl p-5">
            <p className="font-medium text-ink" data-testid="launch-notice">
              Learning opens from Ludwitt/Hult
            </p>
            <p className="mt-2 text-ink-muted">
              FinLearnersLab is a Ludwitt/Hult learning app. Start it from your course so
              your progress is recorded against your account. You are welcome to
              read about it here first.
            </p>
          </Card>
        )}

        <Disclaimer text={EDUCATIONAL_DISCLAIMER} />
      </header>

      {/* ------------------------------------------------------- How it works */}
      <section aria-labelledby="how-heading" className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Eyebrow>How FinLearnersLab works</Eyebrow>
          <h2
            id="how-heading"
            className="text-2xl font-semibold tracking-tight text-ink"
          >
            One loop, four times over
          </h2>
        </div>

        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LOOP.map((entry, index) => (
            <li
              key={entry.step}
              className="rounded-xl border border-border-subtle bg-surface p-4"
            >
              <p className="tabular-figure text-xs text-ink-subtle">
                {String(index + 1).padStart(2, "0")}
              </p>
              <p className="mt-1 font-medium text-ink">{entry.step}</p>
              <p className="mt-1 text-sm text-ink-muted">{entry.detail}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* -------------------------------------------------------- The four labs */}
      <section aria-labelledby="labs-heading" className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Eyebrow>The labs</Eyebrow>
          <h2
            id="labs-heading"
            className="text-2xl font-semibold tracking-tight text-ink"
          >
            Four experiments
          </h2>
        </div>

        <ol className="grid gap-4 sm:grid-cols-2">
          {PUBLISHED_LABS.map((lab) => {
            const state = progress?.labs.find((entry) => entry.slug === lab.slug);

            return (
              <Card
                as="li"
                key={lab.slug}
                className="flex flex-col gap-3 p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-lg font-semibold text-ink">
                    {progress ? (
                      <Link href={`/labs/${lab.slug}`} className="underline">
                        {lab.title}
                      </Link>
                    ) : (
                      lab.title
                    )}
                  </h3>
                  {state ? (
                    <Pill tone={STATUS_TONE[state.status]}>
                      {STATUS_LABEL[state.status]}
                    </Pill>
                  ) : null}
                </div>

                <p className="text-ink-muted">{lab.shortDescription}</p>

                <ul className="flex flex-col gap-1 text-sm text-ink-subtle">
                  {lab.objectives.slice(0, 3).map((objective) => (
                    <li key={objective}>· {objective}</li>
                  ))}
                </ul>

                {state ? (
                  <p className="tabular-figure mt-auto pt-2 text-sm text-ink-subtle">
                    {state.requiredScenariosAttempted} of{" "}
                    {state.requiredScenariosTotal} experiments submitted
                  </p>
                ) : null}

                {progress ? (
                  <p className="pt-1">
                    <Link
                      href={`/labs/${lab.slug}`}
                      className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline"
                    >
                      {state?.status === "completed"
                        ? "Revisit this lab"
                        : state?.status === "in_progress"
                          ? "Continue this lab"
                          : "Start this lab"}
                    </Link>
                  </p>
                ) : null}
              </Card>
            );
          })}
        </ol>
      </section>

      {/* ------------------------------------------------------ Why simulation */}
      <section aria-labelledby="why-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Eyebrow>Why simulation</Eyebrow>
          <h2
            id="why-heading"
            className="text-2xl font-semibold tracking-tight text-ink"
          >
            Because the tradeoff is the lesson
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="p-5">
            <p className="font-medium text-ink">Decisions, not definitions</p>
            <p className="mt-2 text-sm text-ink-muted">
              Money problems are rarely about not knowing a term. They are about
              a finite amount having to cover competing things. FinLearnersLab puts you in
              that position and shows what each choice costs.
            </p>
          </Card>
          <Card className="p-5">
            <p className="font-medium text-ink">Hypothetical situations</p>
            <p className="mt-2 text-sm text-ink-muted">
              Every scenario is invented for teaching. The figures are realistic
              but they are not yours, and every assumption behind a number is shown
              next to it.
            </p>
          </Card>
          <Card className="p-5">
            <p className="font-medium text-ink">Educational, not advisory</p>
            <p className="mt-2 text-sm text-ink-muted">
              FinLearnersLab explains how things work. It does not tell you what to do with
              your money, recommend anything to buy, or imply that a simulated
              result will happen.
            </p>
          </Card>
        </div>
      </section>

      <footer className="mt-auto border-t border-border-subtle pt-6">
        <Disclaimer text={EDUCATIONAL_DISCLAIMER} variant="footer" />
      </footer>
    </main>
  );
}
