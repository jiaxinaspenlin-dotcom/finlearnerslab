import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { FinanceBrain, type ConceptState } from "@/components/FinanceBrain";
import { LearnerChrome } from "@/components/LearnerChrome";
import { Disclaimer, Eyebrow } from "@/components/ui/primitives";
import { CONCEPTS } from "@/content/finance-brain";
import { PUBLISHED_LABS } from "@/content/labs";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";
import { recordInternalActivity } from "@/lib/learning/activity";
import { getLearnerProgress } from "@/lib/learning/progress";
import { getCurrentSession } from "@/lib/session/session";

/**
 * Finance Brain — the concept map.
 *
 * Supplemental to the four labs, never a competing curriculum: every concept
 * routes back into the lab that practises it.
 *
 * Concept state is DERIVED from progress the learner already has. There is no
 * mastery score and no ranking — three plain states, computed from whether the
 * relevant lab has been opened and whether a decision has been submitted in it.
 */

export const metadata: Metadata = {
  title: "Finance Brain",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function FinanceBrainPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/launch/error");

  const progress = await getLearnerProgress(session.userId);

  await recordInternalActivity({
    userId: session.userId,
    learningSessionId: session.sessionId,
    activityType: "finance_brain_opened",
  });

  const states: Record<string, ConceptState> = {};
  for (const concept of CONCEPTS) {
    const lab = concept.labSlug
      ? progress.labs.find((entry) => entry.slug === concept.labSlug)
      : undefined;

    states[concept.id] =
      lab === undefined || lab.status === "not_started"
        ? "not_explored"
        : lab.totalAttempts > 0
          ? "practiced"
          : "explored";
  }

  const labTitles = Object.fromEntries(
    PUBLISHED_LABS.map((lab) => [lab.slug, lab.title]),
  );

  return (
    <LearnerChrome current="finance-brain">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-5 py-10 sm:px-6">
        <header className="flex flex-col gap-3">
          <Eyebrow>Finance Brain</Eyebrow>
          <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            How the ideas connect
          </h1>
          <p className="max-w-2xl text-ink-muted">
            Every concept here comes from the four labs. Follow a connection to see
            how one idea shapes another, then jump into the lab that practises it.
            Your state comes from your own progress — there is no score.
          </p>
        </header>

        <FinanceBrain states={states} labTitles={labTitles} />

        <footer className="mt-auto border-t border-border-subtle pt-6">
          <Disclaimer text={EDUCATIONAL_DISCLAIMER} variant="footer" />
        </footer>
      </main>
    </LearnerChrome>
  );
}
