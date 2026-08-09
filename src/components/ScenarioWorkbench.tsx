"use client";

import { useId, useMemo, useState } from "react";

import type { ScenarioResult } from "@/content/types";
import { dollarsToCents, formatCents } from "@/lib/finance/money";
import type { FormField, FormSpec } from "@/lib/learning/scenario-form";

/**
 * A generic scenario form.
 *
 * Deliberately knows nothing about budgets, APRs, or compounding — it renders the
 * fields a `FormSpec` describes and posts an envelope. Evaluation happens on the
 * server; this component never computes a result, only displays one.
 *
 * Stage 3 replaces this with the polished workbench. It is accessible now because
 * accessibility is not a polish pass: every input has a real label, errors are
 * announced, and no allocation depends on dragging anything.
 */

interface Props {
  readonly labSlug: string;
  readonly scenarioSlug: string;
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

export function ScenarioWorkbench({
  labSlug,
  scenarioSlug,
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
  const statusId = useId();

  const moneyFields = spec.fields.filter(
    (field): field is Extract<FormField, { kind: "money" }> =>
      field.kind === "money",
  );

  const runningTotalCents = useMemo(() => {
    if (!spec.runningTotal) return null;
    return moneyFields.reduce((sum, field) => {
      const cents = dollarsToCents(values[field.name] ?? "");
      return sum + (cents ?? 0);
    }, 0);
  }, [moneyFields, spec.runningTotal, values]);

  function buildPayload(): { ok: true; response: unknown } | { ok: false; issues: string[] } {
    const problems: string[] = [];
    const flat: Record<string, unknown> = {};

    for (const field of spec.fields) {
      const raw = values[field.name] ?? "";

      if (field.kind === "money") {
        const cents = dollarsToCents(raw);
        if (cents === null) {
          problems.push(`${field.label}: enter an amount like 250.00`);
          continue;
        }
        flat[field.name] = cents;
      } else if (field.kind === "numberChoice") {
        flat[field.name] = Number(raw);
      } else {
        flat[field.name] = raw;
      }
    }

    if (problems.length > 0) return { ok: false, issues: problems };

    return {
      ok: true,
      response:
        spec.envelope === "allocations" ? { allocations: flat } : flat,
    };
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIssues([]);

    const payload = buildPayload();
    if (!payload.ok) {
      setIssues(payload.issues);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/labs/${labSlug}/scenarios/${scenarioSlug}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ response: payload.response }),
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
          body.issues && body.issues.length > 0
            ? body.issues
            : [body.error ?? "That submission could not be recorded."],
        );
        return;
      }

      setResult(body.result ?? null);
      setAttemptNumber(body.attemptNumber ?? attemptNumber + 1);
    } catch {
      setIssues(["FinLab could not reach the server. Please try again."]);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-lg border border-border-subtle bg-surface p-6"
      data-testid={`scenario-${scenarioSlug}`}
    >
      <h3 id={headingId} className="text-lg font-semibold text-ink">
        {title}
      </h3>
      <p className="mt-2 text-ink-muted">{prompt}</p>

      {spec.situation ? (
        <p className="mt-4 rounded-md bg-surface-sunken p-4 text-sm text-ink-muted">
          {spec.situation}
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-5" noValidate>
        <fieldset className="flex flex-col gap-4 border-0 p-0">
          <legend className="sr-only">Your decision</legend>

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
          <p
            className="finlab-figure rounded-md bg-surface-sunken px-4 py-3 text-sm text-ink"
            aria-live="polite"
            data-testid="running-total"
          >
            {spec.runningTotal.label}: {formatCents(runningTotalCents)} of{" "}
            {formatCents(spec.runningTotal.targetCents)} (
            {spec.runningTotal.targetLabel}). Difference:{" "}
            {formatCents(spec.runningTotal.targetCents - runningTotalCents)}.
          </p>
        ) : null}

        {issues.length > 0 ? (
          <div
            role="alert"
            className="rounded-md border border-critical bg-critical-wash p-4"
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

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-accent px-4 py-2 font-medium text-accent-on hover:bg-accent-hover disabled:opacity-60"
            data-testid="submit-decision"
          >
            {submitting
              ? "Submitting…"
              : result
                ? "Try again"
                : "Submit decision"}
          </button>

          {attemptNumber > 0 ? (
            <p className="text-sm text-ink-subtle" data-testid="attempt-count">
              {attemptNumber === 1
                ? "1 submission so far"
                : `${attemptNumber} submissions so far`}
            </p>
          ) : null}
        </div>
      </form>

      {result ? (
        <ResultPanel result={result} statusId={statusId} slug={scenarioSlug} />
      ) : null}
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
    return (
      <div className="flex flex-col gap-1">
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
          <span aria-hidden="true" className="text-ink-muted">
            $
          </span>
          <input
            id={id}
            name={field.name}
            type="text"
            inputMode="decimal"
            value={value}
            aria-describedby={field.help ? helpId : undefined}
            onChange={(event) => onChange(event.target.value)}
            className="finlab-figure w-40 rounded-md border border-border-strong bg-surface px-3 py-2 text-ink"
          />
        </div>
      </div>
    );
  }

  if (field.kind === "numberChoice") {
    return (
      <div className="flex flex-col gap-1">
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
          className="w-56 rounded-md border border-border-strong bg-surface px-3 py-2 text-ink"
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

  // A radio group rather than a select: each option carries an explanation, and
  // the choice is the substance of the scenario.
  return (
    <fieldset className="flex flex-col gap-2 border-0 p-0">
      <legend className="font-medium text-ink">{field.label}</legend>
      {field.options.map((option) => (
        <label
          key={option.value}
          className="flex items-start gap-3 rounded-md border border-border-subtle p-3"
        >
          <input
            type="radio"
            name={field.name}
            value={option.value}
            checked={value === option.value}
            onChange={(event) => onChange(event.target.value)}
            className="mt-1"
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

function ResultPanel({
  result,
  statusId,
  slug,
}: {
  result: ScenarioResult;
  statusId: string;
  slug: string;
}) {
  return (
    <div
      className="mt-6 border-t border-border-subtle pt-6"
      data-testid={`result-${slug}`}
    >
      <h4 className="text-base font-semibold text-ink">Result</h4>

      {/* The single sentence a screen reader announces. */}
      <p
        id={statusId}
        role="status"
        className="mt-2 text-ink"
        data-testid="result-summary"
      >
        {result.summary}
      </p>

      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {result.figures.map((figure) => (
          <div key={figure.label} className="rounded-md bg-surface-sunken p-3">
            <dt className="text-sm text-ink-subtle">{figure.label}</dt>
            <dd className="finlab-figure text-lg text-ink">{figure.value}</dd>
          </div>
        ))}
      </dl>

      <h4 className="mt-6 text-base font-semibold text-ink">Why this matters</h4>
      <ul className="mt-2 flex flex-col gap-3">
        {result.observations.map((observation) => (
          <li
            key={observation.id}
            className="rounded-md border border-border-subtle p-4"
          >
            {/* Tone is carried by the label text, never by colour alone. */}
            <p className="font-medium text-ink">
              <span className="finlab-figure mr-2 text-xs uppercase tracking-wider text-ink-subtle">
                {toneLabel(observation.tone)}
              </span>
              {observation.title}
            </p>
            <p className="mt-1 text-ink-muted">{observation.body}</p>
          </li>
        ))}
      </ul>

      <h4 className="mt-6 text-base font-semibold text-ink">
        What this calculation assumes
      </h4>
      <ul className="mt-2 list-disc pl-5 text-sm text-ink-muted">
        {result.assumptions.map((assumption) => (
          <li key={assumption}>{assumption}</li>
        ))}
      </ul>
    </div>
  );
}

function toneLabel(tone: ScenarioResult["observations"][number]["tone"]): string {
  switch (tone) {
    case "positive":
      return "Working";
    case "caution":
      return "Watch";
    case "critical":
      return "Problem";
    default:
      return "Note";
  }
}
