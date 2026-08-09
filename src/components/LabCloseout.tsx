"use client";

import { useId, useState } from "react";

/**
 * Reflection and completion.
 *
 * Completion posts NO body. There is no `completed` flag to send — the server
 * decides, from persisted attempts and reflections, whether the lab is finished.
 * A refusal here is the server saying "not yet", not a client-side validation.
 */

interface Props {
  readonly labSlug: string;
  readonly reflectionPrompt: string;
  readonly initialReflection: string;
  readonly initiallyCompleted: boolean;
}

export function LabCloseout({
  labSlug,
  reflectionPrompt,
  initialReflection,
  initiallyCompleted,
}: Props) {
  const [reflection, setReflection] = useState(initialReflection);
  const [reflectionSaved, setReflectionSaved] = useState(
    initialReflection.length > 0,
  );
  const [completed, setCompleted] = useState(initiallyCompleted);
  const [issues, setIssues] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);

  const reflectionId = useId();

  async function saveReflection(event: React.FormEvent) {
    event.preventDefault();
    setIssues([]);
    setBusy(true);

    try {
      const response = await fetch(`/api/labs/${labSlug}/reflection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: reflection }),
      });

      const body = (await response.json()) as { error?: string; issues?: string[] };

      if (!response.ok) {
        setIssues(body.issues?.length ? body.issues : [body.error ?? "Could not save."]);
        return;
      }

      setReflectionSaved(true);
    } catch {
      setIssues(["FinLab could not reach the server. Please try again."]);
    } finally {
      setBusy(false);
    }
  }

  async function complete() {
    setIssues([]);
    setBusy(true);

    try {
      // No body: completion is the server's decision, not a claim we make.
      const response = await fetch(`/api/labs/${labSlug}/complete`, {
        method: "POST",
      });

      const body = (await response.json()) as { error?: string; issues?: string[] };

      if (!response.ok) {
        setIssues(body.issues?.length ? body.issues : [body.error ?? "Not yet."]);
        return;
      }

      setCompleted(true);
    } catch {
      setIssues(["FinLab could not reach the server. Please try again."]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="closeout-heading"
      className="rounded-lg border border-border-subtle bg-surface p-6"
    >
      <h2 id="closeout-heading" className="text-xl font-semibold text-ink">
        Lab notebook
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
          onChange={(event) => {
            setReflection(event.target.value);
            setReflectionSaved(false);
          }}
          className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-ink"
          data-testid="reflection-input"
        />
        <p className="text-sm text-ink-subtle">
          Your reflection is private to you. It is never shared with other learners
          and is never sent to Ludwitt/Hult.
        </p>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md border border-border-strong px-4 py-2 font-medium text-ink hover:bg-surface-sunken disabled:opacity-60"
            data-testid="save-reflection"
          >
            Save reflection
          </button>
          {reflectionSaved ? (
            <p className="text-sm text-positive" role="status">
              Reflection saved
            </p>
          ) : null}
        </div>
      </form>

      {issues.length > 0 ? (
        <div
          role="alert"
          className="mt-4 rounded-md border border-caution bg-caution-wash p-4"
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

      <div className="mt-6 border-t border-border-subtle pt-6">
        {completed ? (
          <p
            className="font-medium text-positive"
            role="status"
            data-testid="lab-completed"
          >
            Lab complete. Your progress has been recorded.
          </p>
        ) : (
          <button
            type="button"
            onClick={complete}
            disabled={busy}
            className="rounded-md bg-accent px-4 py-2 font-medium text-accent-on hover:bg-accent-hover disabled:opacity-60"
            data-testid="complete-lab"
          >
            Mark this lab complete
          </button>
        )}
      </div>
    </section>
  );
}
