"use client";

import { useId, useMemo, useState, type FormEvent } from "react";

import { ScenarioChart } from "@/components/charts/ScenarioChart";
import type { ObservationTone, ScenarioResult } from "@/content/types";
import { dollarsToCents, formatCents } from "@/lib/finance/money";
import type { FormField, FormSpec } from "@/lib/learning/scenario-form";

/**
 * The scenario workbench — the core interaction of every lab.
 *
 * Deliberately generic: it renders whatever a `FormSpec` describes and posts an
 * envelope. It knows nothing about budgets, APRs, or compounding, so adding a
 * scenario kind means describing its fields, not writing new UI.
 *
 * Three rules it never breaks:
 *
 *  1. It does not compute a result. The running total is a live preview built
 *     from the same shared `dollarsToCents`, but the FIGURES a learner acts on
 *     always come from the server's evaluation.
 *  2. Submission is blocked while the response is invalid, and the reason is
 *     announced rather than merely coloured.
 *  3. Retrying never destroys previous attempts — the server keeps every one, and
 *     the attempt count stays visible.
 */

interface Props {
  readonly labSlug: string;
  readonly scenarioSlug: string;
  readonly index: number;
  readonly total: number;
  readonly title: string;
  readonly prompt: string;
  readonly spec: FormSpec;
  readonly initialAttemptCount: number;
}

type Values = Record<string, string>;

function initialValues(spec: FormSpec): Values {
  const values: Values = {};
  for (const field of spec.fields) {
    values[field.name] =
      field.kind === "money"
        ? (field.defaultCents / 100).toFixed(2)
        : String(field.defaultValue);
  }
  return values;
}

const TONE_LABEL: Record<ObservationTone, string> = {
  neutral: "Note",
  positive: "Working",
  caution: "Watch",
  critical: "Problem",
};

const TONE_BORDER: Record<ObservationTone, string> = {
  neutral: "border-border-subtle",
  positive: "border-positive",
  caution: "border-caution",
  critical: "border-critical",
};

export function ScenarioWorkbench({
  labSlug,
  scenarioSlug,
  index,
  total,
  title,
  prompt,
  spec,
  initialAttemptCount,
}: Props) {
  const [values, setValues] = useState<Values>(() => initialValues(spec));
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [attemptNumber, setAttemptNumber] = useState(initialAttemptCount);
  const [issues, setIssues] = useState<readonly string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const headingId = useId();
  const errorSummaryId = useId();

  const moneyFields = useMemo(
    () =>
      spec.fields.filter(
        (field): field is Extract<FormField, { kind: "money" }> =>
          field.kind === "money",
      ),
    [spec.fields],
  );

  /** Live preview only. The server remains authoritative at submission. */
  const runningTotalCents = useMemo(() => {
    if (!spec.runningTotal) return null;
    return moneyFields.reduce((sum, field) => {
      const cents = dollarsToCents(values[field.name] ?? "");
      return sum + (cents ?? 0);
    }, 0);
  }, [moneyFields, spec.runningTotal, values]);

  /** Fields that cannot be parsed at all. Submission is blocked while any exist. */
  const localErrors = useMemo(() => {
    const problems: string[] = [];
    for (const field of spec.fields) {
      if (field.kind !== "money") continue;
      const cents = dollarsToCents(values[field.name] ?? "");
      if (cents === null) {
        problems.push(`${field.label}: enter an amount such as 250.00`);
      } else if (field.maxCents !== undefined && cents > field.maxCents) {
        problems.push(
          `${field.label}: cannot be more than ${formatCents(field.maxCents)}`,
        );
      }
    }
    return problems;
  }, [spec.fields, values]);

  const canSubmit = localErrors.length === 0 && !submitting;

  function buildPayload(): unknown {
    const flat: Record<string, unknown> = {};
    for (const field of spec.fields) {
      const raw = values[field.name] ?? "";
      if (field.kind === "money") {
        flat[field.name] = dollarsToCents(raw) ?? 0;
      } else if (field.kind === "numberChoice") {
        flat[field.name] = Number(raw);
      } else {
        flat[field.name] = raw;
      }
    }
    return spec.envelope === "allocations" ? { allocations: flat } : flat;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (localErrors.length > 0) {
      setIssues(localErrors);
      document.getElementById(errorSummaryId)?.focus();
      return;
    }

    setIssues([]);
    setSubmitting(true);

    try {
      const response = await fetch(
        `/api/labs/${labSlug}/scenarios/${scenarioSlug}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ response: buildPayload() }),
        },
      );

      const body = (await response.json()) as {
        result?: ScenarioResult;
        attemptNumber?: number;
        error?: string;
        issues?: string[];
      };

      if (!response.ok) {
        setIssues(
          body.issues?.length
            ? body.issues
            : [body.error ?? "That submission could not be recorded."],
        );
        return;
      }

      setResult(body.result ?? null);
      setAttemptNumber(body.attemptNumber ?? attemptNumber + 1);
    } catch {
      setIssues([
        "FinLearnersLab could not reach the server. Your previous submissions are safe — please try again.",
      ]);
    } finally {
      setSubmitting(false);
    }
  }

  const difference = spec.runningTotal && runningTotalCents !== null
    ? spec.runningTotal.targetCents - runningTotalCents
    : null;

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-border-strong bg-surface-sunken p-5 sm:p-6"
      data-testid={`scenario-${scenarioSlug}`}
    >
      <p className="tabular-figure text-xs uppercase tracking-[0.18em] text-ink-subtle">
        Experiment {index} of {total}
      </p>
      <h3 id={headingId} className="mt-2 text-xl font-semibold text-ink">
        {title}
      </h3>
      <p className="mt-2 text-ink-muted">{prompt}</p>

      {spec.situation ? (
        <div className="mt-4 rounded-lg border border-border-subtle bg-surface p-4">
          <p className="tabular-figure text-xs uppercase tracking-[0.18em] text-ink-subtle">
            The situation
          </p>
          <p className="mt-2 text-ink-muted">{spec.situation}</p>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-5" noValidate>
        <fieldset className="flex flex-col gap-4 border-0 p-0">
          <legend className="tabular-figure text-xs uppercase tracking-[0.18em] text-ink-subtle">
            Your decision
          </legend>

          {spec.fields.map((field) => (
            <FieldControl
              key={field.name}
              field={field}
              value={values[field.name] ?? ""}
              onChange={(next) =>
                setValues((current) => ({ ...current, [field.name]: next }))
              }
            />
          ))}
        </fieldset>

        {spec.runningTotal && runningTotalCents !== null ? (
          <div
            className="sticky bottom-2 z-10 rounded-lg border border-border-strong bg-surface p-4 shadow-sm"
            data-testid="running-total"
          >
            {/* Announced as it changes, so the total is not visual-only. */}
            <p aria-live="polite" className="text-sm text-ink-muted">
              <span className="font-medium text-ink">
                {spec.runningTotal.label}:{" "}
                <span className="tabular-figure">
                  {formatCents(runningTotalCents)}
                </span>
              </span>{" "}
              of {formatCents(spec.runningTotal.targetCents)} (
              {spec.runningTotal.targetLabel}).{" "}
              {difference !== null && difference < 0 ? (
                <span className="font-medium text-critical">
                  Over by {formatCents(Math.abs(difference))}.
                </span>
              ) : (
                <span>
                  {formatCents(difference ?? 0)} left to assign.
                </span>
              )}
            </p>
          </div>
        ) : null}

        {issues.length > 0 ? (
          <div
            id={errorSummaryId}
            tabIndex={-1}
            role="alert"
            className="rounded-lg border border-critical bg-critical-wash p-4"
            data-testid="scenario-errors"
          >
            <p className="font-medium text-critical">
              This submission could not be recorded
            </p>
            <ul className="mt-2 list-disc pl-5 text-sm text-critical">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={!canSubmit}
            aria-describedby={localErrors.length > 0 ? errorSummaryId : undefined}
            className="min-h-11 rounded-lg bg-accent px-5 py-2.5 font-medium text-accent-on transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="submit-decision"
          >
            {submitting
              ? "Submitting…"
              : result
                ? "Try another approach"
                : "Submit decision"}
          </button>

          {attemptNumber > 0 ? (
            <p className="text-sm text-ink-subtle" data-testid="attempt-count">
              {attemptNumber === 1
                ? "1 submission so far"
                : `${attemptNumber} submissions so far`}{" "}
              · every attempt is kept
            </p>
          ) : null}
        </div>

        {localErrors.length > 0 ? (
          <p className="text-sm text-ink-subtle">
            Fix the amounts above to submit.
          </p>
        ) : null}
      </form>

      {result ? <ResultPanel result={result} slug={scenarioSlug} /> : null}
    </section>
  );
}

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: FormField;
  value: string;
  onChange: (next: string) => void;
}) {
  const id = useId();
  const helpId = `${id}-help`;

  if (field.kind === "money") {
    const cents = dollarsToCents(value);
    const overMax =
      cents !== null && field.maxCents !== undefined && cents > field.maxCents;
    const invalid = cents === null || overMax;

    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="font-medium text-ink">
          {field.label}
        </label>
        {field.help ? (
          <p id={helpId} className="text-sm text-ink-subtle">
            {field.help}
            {field.maxCents !== undefined
              ? ` Up to ${formatCents(field.maxCents)}.`
              : ""}
          </p>
        ) : null}
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="tabular-figure text-ink-muted">
            $
          </span>
          <input
            id={id}
            name={field.name}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            aria-describedby={field.help ? helpId : undefined}
            aria-invalid={invalid || undefined}
            onChange={(event) => onChange(event.target.value)}
            className={`tabular-figure min-h-11 w-40 rounded-lg border bg-surface px-3 py-2 text-ink ${
              invalid ? "border-critical" : "border-border-strong"
            }`}
          />
        </div>
        {invalid ? (
          <p className="text-sm text-critical">
            {cents === null
              ? "Enter an amount such as 250.00"
              : `Cannot be more than ${formatCents(field.maxCents ?? 0)}`}
          </p>
        ) : null}
      </div>
    );
  }

  if (field.kind === "numberChoice") {
    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="font-medium text-ink">
          {field.label}
        </label>
        {field.help ? (
          <p id={helpId} className="text-sm text-ink-subtle">
            {field.help}
          </p>
        ) : null}
        <select
          id={id}
          name={field.name}
          value={value}
          aria-describedby={field.help ? helpId : undefined}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-11 w-full max-w-xs rounded-lg border border-border-strong bg-surface px-3 py-2 text-ink"
        >
          {field.options.map((option) => (
            <option key={option.value} value={String(option.value)}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  // A radio group, not a select: each option carries an explanation, and the
  // choice IS the substance of the scenario.
  return (
    <fieldset className="flex flex-col gap-2 border-0 p-0">
      <legend className="font-medium text-ink">{field.label}</legend>
      {field.options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border-subtle bg-surface p-3 hover:border-border-strong"
        >
          <input
            type="radio"
            name={field.name}
            value={option.value}
            checked={value === option.value}
            onChange={(event) => onChange(event.target.value)}
            className="mt-1 h-4 w-4"
          />
          <span>
            <span className="block font-medium text-ink">{option.label}</span>
            {option.help ? (
              <span className="block text-sm text-ink-subtle">{option.help}</span>
            ) : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * Feedback, structured as learning rather than grading.
 *
 * Observation → why it happened → the tradeoff → what this assumes. There is no
 * score, no pass/fail, and no red "wrong" state; a critical tone means a real
 * consequence occurred, not that the learner failed.
 */
function ResultPanel({
  result,
  slug,
}: {
  result: ScenarioResult;
  slug: string;
}) {
  return (
    <div
      className="mt-8 rounded-xl border border-border-subtle bg-surface p-5 sm:p-6"
      data-testid={`result-${slug}`}
    >
      <p className="tabular-figure text-xs uppercase tracking-[0.18em] text-ink-subtle">
        Observation
      </p>
      <h4 className="mt-2 text-xl font-semibold text-ink">{result.headline}</h4>

      {/*
        The single sentence a screen reader announces. `role="status"` so it is
        read when the result arrives, without stealing focus from the form.
      */}
      <p
        role="status"
        className="mt-3 text-ink-muted"
        data-testid="result-summary"
      >
        {result.summary}
      </p>

      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        {result.figures.map((figure) => (
          <div
            key={figure.label}
            className="rounded-lg border border-border-subtle bg-surface-sunken p-3"
          >
            <dt className="text-sm text-ink-muted">{figure.label}</dt>
            <dd className="tabular-figure mt-0.5 text-lg text-ink">
              {figure.value}
            </dd>
          </div>
        ))}
      </dl>

      {result.visuals?.map((visual, position) => (
        <ScenarioChart key={`${visual.kind}-${position}`} visual={visual} />
      ))}

      <h5 className="mt-8 text-base font-semibold text-ink">Why this matters</h5>
      <ul className="mt-3 flex flex-col gap-3">
        {result.observations.map((observation) => (
          <li
            key={observation.id}
            className={`rounded-lg border-l-4 border border-border-subtle bg-surface-sunken p-4 ${TONE_BORDER[observation.tone]}`}
          >
            <p className="flex flex-wrap items-baseline gap-x-2 font-medium text-ink">
              {/* Tone in words, so colour is never the only signal. */}
              <span className="tabular-figure text-xs uppercase tracking-[0.14em] text-ink-subtle">
                {TONE_LABEL[observation.tone]}
              </span>
              {observation.title}
            </p>
            <p className="mt-1.5 text-ink-muted">{observation.body}</p>
          </li>
        ))}
      </ul>

      <details className="mt-6 rounded-lg border border-border-subtle bg-surface-sunken p-4">
        <summary className="cursor-pointer font-medium text-ink">
          What this calculation assumes
        </summary>
        <ul className="mt-3 list-disc pl-5 text-sm text-ink-muted">
          {result.assumptions.map((assumption) => (
            <li key={assumption}>{assumption}</li>
          ))}
        </ul>
      </details>

      <p className="mt-5 text-sm text-ink-subtle">
        There is no score here. Change your decision above and submit again to see
        what moves — every attempt is kept.
      </p>
    </div>
  );
}
