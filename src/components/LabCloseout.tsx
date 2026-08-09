"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

/**
 * Reflection and completion — the end of the learning loop.
 *
 * Completion posts NO body. There is no `completed` flag to send; the server
 * decides from persisted attempts and reflections. A refusal here is the server
 * saying "not yet", which is why it renders as guidance rather than as an error.
 *
 * The UI never claims completion before the server confirms it.
 */

interface Props {
  readonly labSlug: string;
  readonly reflectionPrompt: string;
  readonly initialReflection: string;
  readonly initiallyCompleted: boolean;
  readonly conceptCount: number;
  readonly requiredScenarioCount: number;
  readonly nextLab: { readonly slug: string; readonly title: string } | null;
}

export function LabCloseout({
  labSlug,
  reflectionPrompt,
  initialReflection,
  initiallyCompleted,
  conceptCount,
  requiredScenarioCount,
  nextLab,
}: Props) {
  const [reflection, setReflection] = useState(initialReflection);
  const [savedText, setSavedText] = useState(initialReflection);
  const [completed, setCompleted] = useState(initiallyCompleted);
  const [issues, setIssues] = useState<readonly string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reflectionId = useId();
  const helpId = useId();

  const isSaved = reflection.trim().length > 0 && reflection === savedText;

  async function saveReflection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIssues([]);
    setNotice(null);
    setBusy(true);

    try {
      const response = await fetch(`/api/labs/${labSlug}/reflection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: reflection }),
      });

      const body = (await response.json()) as { error?: string; issues?: string[] };

      if (!response.ok) {
        // The learner's text is never cleared by a validation failure.
        setIssues(
          body.issues?.length ? body.issues : [body.error ?? "Could not save."],
        );
        return;
      }

      setSavedText(reflection);
      setNotice("Reflection saved.");
    } catch {
      setIssues([
        "FinLearnersLab could not reach the server. Your text is still here — please try again.",
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function complete() {
    setIssues([]);
    setNotice(null);
    setBusy(true);

    try {
      // No body: completion is the server's decision, not a claim we make.
      const response = await fetch(`/api/labs/${labSlug}/complete`, {
        method: "POST",
      });

      const body = (await response.json()) as { error?: string; issues?: string[] };

      if (!response.ok) {
        setIssues(
          body.issues?.length ? body.issues : [body.error ?? "Not finished yet."],
        );
        return;
      }

      setCompleted(true);
    } catch {
      setIssues(["FinLearnersLab could not reach the server. Please try again."]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="closeout-heading"
      className="rounded-xl border border-border-subtle bg-surface p-5 sm:p-6"
    >
      <p className="tabular-figure text-xs uppercase tracking-[0.18em] text-ink-subtle">
        Lab notebook
      </p>
      <h2 id="closeout-heading" className="mt-2 text-2xl font-semibold text-ink">
        Reflection
      </h2>

      <form onSubmit={saveReflection} className="mt-4 flex flex-col gap-3">
        <label htmlFor={reflectionId} className="font-medium text-ink">
          {reflectionPrompt}
        </label>
        <textarea
          id={reflectionId}
          name="reflection"
          rows={4}
          value={reflection}
          aria-describedby={helpId}
          onChange={(event) => {
            setReflection(event.target.value);
            setNotice(null);
          }}
          className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-ink"
          data-testid="reflection-input"
        />
        <p id={helpId} className="text-sm text-ink-subtle">
          Private to you. It is never shown to other learners, and it is never sent
          to Ludwitt/Hult.
        </p>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={busy || reflection.trim().length === 0}
            className="min-h-11 rounded-lg border border-border-strong px-4 py-2 font-medium text-ink hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="save-reflection"
          >
            {isSaved ? "Update reflection" : "Save reflection"}
          </button>

          {/* Announced on save, not merely coloured. */}
          <p role="status" className="text-sm text-positive">
            {notice ?? (isSaved ? "Reflection saved" : "")}
          </p>
        </div>
      </form>

      {issues.length > 0 ? (
        <div
          role="alert"
          className="mt-5 rounded-lg border border-caution bg-caution-wash p-4"
          data-testid="closeout-errors"
        >
          <p className="font-medium text-caution">Not finished yet</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-caution">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-8 border-t border-border-subtle pt-6">
        {completed ? (
          <div data-testid="lab-completed">
            <p className="tabular-figure text-xs uppercase tracking-[0.18em] text-ink-subtle">
              Completed
            </p>
            <h3 className="mt-2 text-xl font-semibold text-positive" role="status">
              Lab complete
            </h3>
            <ul className="mt-3 flex flex-col gap-1 text-ink-muted">
              <li>{conceptCount} concepts explored</li>
              <li>
                {requiredScenarioCount}{" "}
                {requiredScenarioCount === 1 ? "experiment" : "experiments"}{" "}
                completed
              </li>
              <li>Reflection saved</li>
            </ul>

            <div className="mt-5 flex flex-wrap gap-3">
              {nextLab ? (
                <Link
                  href={`/labs/${nextLab.slug}`}
                  className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 font-medium text-accent-on hover:bg-accent-hover"
                  data-testid="next-lab"
                >
                  Next: {nextLab.title}
                </Link>
              ) : (
                <Link
                  href="/progress"
                  className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 font-medium text-accent-on hover:bg-accent-hover"
                >
                  See your progress
                </Link>
              )}
              <Link
                href="/labs"
                className="inline-flex min-h-11 items-center rounded-lg border border-border-strong px-5 py-2.5 font-medium text-ink hover:bg-surface-sunken"
              >
                All labs
              </Link>
            </div>
          </div>
        ) : (
          <>
            <h3 className="text-lg font-semibold text-ink">Finish this lab</h3>
            <p className="mt-1 text-ink-muted">
              A lab is complete once every experiment has a submission and your
              reflection is saved.
            </p>
            <button
              type="button"
              onClick={complete}
              disabled={busy}
              className="mt-4 min-h-11 rounded-lg bg-accent px-5 py-2.5 font-medium text-accent-on hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="complete-lab"
            >
              Mark this lab complete
            </button>
          </>
        )}
      </div>
    </section>
  );
}
