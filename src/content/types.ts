import type { z } from "zod";

/**
 * The authored-content contract.
 *
 * Lab and scenario content lives in typed TypeScript under `src/content/labs/`
 * and is the source of truth. It is upserted into Postgres by an idempotent seed
 * so that attempts and progress have real foreign keys — but nothing reads
 * teaching text or evaluation logic out of the database.
 *
 * Two properties matter most:
 *
 *  * Evaluation is a PURE FUNCTION of the learner's response and the scenario's
 *    authored data. Same submission, same feedback, every time. No language model
 *    is involved in producing a number or a judgement.
 *  * Every scenario produces the SAME result shape, so one generic renderer can
 *    present all four labs without special-casing.
 */

export type ScenarioKind =
  | "budget_allocation"
  | "funding_choice"
  | "debt_plan"
  | "growth_projection";

/** How an observation should read. Never the only carrier of meaning — each has text. */
export type ObservationTone = "neutral" | "positive" | "caution" | "critical";

export interface Observation {
  readonly id: string;
  readonly tone: ObservationTone;
  readonly title: string;
  readonly body: string;
}

export interface Figure {
  readonly label: string;
  /** Preformatted for display. */
  readonly value: string;
  /** The underlying number, for tests and for any later charting. */
  readonly raw?: number;
}

/**
 * Deterministic chart data, computed by the evaluator alongside the figures.
 *
 * Charts are built from THIS, never from a client-side recalculation — the
 * server stays the single source of every number a learner sees.
 *
 * `altText` is mandatory on every visual. A chart without a text equivalent is
 * not information, it is decoration.
 */
export type ScenarioVisual =
  /** Parts of a whole, against an optional cap (income, a cost to cover). */
  | {
      readonly kind: "allocation";
      readonly altText: string;
      readonly capLabel: string;
      readonly capValueCents: number;
      readonly segments: ReadonlyArray<{
        readonly label: string;
        readonly valueCents: number;
        readonly tone: ObservationTone;
      }>;
    }
  /** One or more lines over time. */
  | {
      readonly kind: "series";
      readonly altText: string;
      readonly xLabel: string;
      readonly yLabel: string;
      readonly series: ReadonlyArray<{
        readonly label: string;
        readonly tone: ObservationTone;
        readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
      }>;
    }
  /** Side-by-side magnitudes. */
  | {
      readonly kind: "comparison";
      readonly altText: string;
      readonly bars: ReadonlyArray<{
        readonly label: string;
        readonly valueCents: number;
        readonly caption: string;
        readonly tone: ObservationTone;
      }>;
    };

/**
 * The outcome of evaluating one submission.
 *
 * `summary` is a single sentence that reads correctly on its own, so a screen
 * reader announces a usable result without the learner having to traverse a table.
 */
export interface ScenarioResult {
  readonly headline: string;
  readonly summary: string;
  readonly figures: readonly Figure[];
  readonly observations: readonly Observation[];
  /** Optional chart data. Always accompanied by its own `altText`. */
  readonly visuals?: readonly ScenarioVisual[];
  /**
   * The simplifications behind these numbers, in plain language. Always rendered
   * next to the figures — a projection without its assumptions is a claim.
   */
  readonly assumptions: readonly string[];
}

/** Authoring-time scenario definition, fully typed in both directions. */
export interface ScenarioDefinition<TData, TResponse> {
  readonly slug: string;
  readonly title: string;
  readonly prompt: string;
  readonly order: number;
  /** A lab cannot be completed until every required scenario has an attempt. */
  readonly required: boolean;
  readonly kind: ScenarioKind;
  readonly data: TData;
  /** Validates the learner's raw submission at the server boundary. */
  readonly responseSchema: z.ZodType<TResponse>;
  readonly evaluate: (response: TResponse, data: TData) => ScenarioResult;
}

export type ResponseValidation =
  | { readonly ok: true; readonly result: ScenarioResult }
  | { readonly ok: false; readonly issues: readonly string[] };

/**
 * A scenario with its generic parameters erased, so labs can hold a
 * heterogeneous list while each definition stays type-checked at its own site.
 */
export interface Scenario {
  readonly slug: string;
  readonly title: string;
  readonly prompt: string;
  readonly order: number;
  readonly required: boolean;
  readonly kind: ScenarioKind;
  readonly data: unknown;
  /**
   * Validates and evaluates a raw submission.
   *
   * Validation and evaluation are deliberately fused: there is no way to obtain a
   * result from an unvalidated response, so a route handler cannot forget the
   * check.
   */
  readonly evaluateRaw: (raw: unknown) => ResponseValidation;
}

/**
 * Wraps a typed definition into the erased form.
 *
 * The response type is inferred at the authoring site, so an evaluator that reads
 * a field the schema does not produce is a compile error.
 */
export function defineScenario<TData, TResponse>(
  definition: ScenarioDefinition<TData, TResponse>,
): Scenario {
  return {
    slug: definition.slug,
    title: definition.title,
    prompt: definition.prompt,
    order: definition.order,
    required: definition.required,
    kind: definition.kind,
    data: definition.data,
    evaluateRaw: (raw: unknown): ResponseValidation => {
      const parsed = definition.responseSchema.safeParse(raw);

      if (!parsed.success) {
        // Field paths and reasons only — never the submitted values, which are
        // the learner's private financial answers.
        return {
          ok: false,
          issues: parsed.error.issues.map((issue) =>
            issue.path.length > 0
              ? `${issue.path.join(".")}: ${issue.message}`
              : issue.message,
          ),
        };
      }

      return {
        ok: true,
        result: definition.evaluate(parsed.data, definition.data),
      };
    },
  };
}

export interface ConceptPoint {
  readonly title: string;
  readonly body: string;
}

export interface LabDefinition {
  readonly slug: string;
  readonly order: number;
  readonly title: string;
  readonly shortDescription: string;
  readonly objectives: readonly string[];
  readonly concept: {
    readonly summary: string;
    readonly points: readonly ConceptPoint[];
  };
  readonly scenarios: readonly Scenario[];
  readonly reflectionPrompt: string;
  /** When true, completion also requires a saved reflection. */
  readonly requiresReflection: boolean;
  readonly published: boolean;
}
