import { z } from "zod";

import { LUDWITT_EVENTS } from "@/lib/ludwitt/types";
import type { LabDefinition } from "./types";

/**
 * Validation of AUTHORED content.
 *
 * Content is written by hand, so it is validated like any other untrusted input —
 * at load, once, loudly. A malformed lab should break the build and the test run,
 * not surface as an empty page.
 *
 * This validates the serialisable projection of a lab. Evaluation functions and
 * Zod response schemas cannot be described by a schema; they are type-checked at
 * their authoring site instead, which is where the real guarantee lives.
 */

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const slug = z
  .string()
  .min(3)
  .max(64)
  .regex(SLUG_PATTERN, { error: "must be a lowercase, hyphen-separated slug" });

const scenarioContentSchema = z.object({
  slug,
  title: z.string().min(3).max(120),
  prompt: z.string().min(20),
  order: z.int().min(1),
  required: z.boolean(),
  kind: z.enum([
    "budget_allocation",
    "funding_choice",
    "debt_plan",
    "growth_projection",
  ]),
  data: z.unknown(),
});

export const labContentSchema = z.object({
  slug,
  order: z.int().min(1),
  title: z.string().min(3).max(120),
  shortDescription: z.string().min(20).max(300),
  objectives: z.array(z.string().min(10)).min(3),
  concept: z.object({
    summary: z.string().min(40),
    points: z
      .array(z.object({ title: z.string().min(3), body: z.string().min(40) }))
      .min(2),
  }),
  scenarios: z.array(scenarioContentSchema).min(1),
  reflectionPrompt: z.string().min(15),
  requiresReflection: z.boolean(),
  published: z.boolean(),
});

/**
 * Phrases that would turn educational material into individualised advice, or
 * imply a guaranteed outcome.
 *
 * FinLearnersLab provides educational simulations and general financial-literacy
 * information — not individualised financial, investment, tax, or legal advice —
 * and this is the automated half of keeping that true as content is edited.
 */
export const PROHIBITED_CONTENT_PATTERNS: ReadonlyArray<{
  readonly label: string;
  readonly pattern: RegExp;
}> = [
  { label: "directive advice", pattern: /\byou should (?:buy|invest|purchase|open|put)\b/i },
  { label: "recommendation", pattern: /\bwe recommend\b/i },
  { label: "recommendation", pattern: /\bour advice\b/i },
  { label: "recommendation", pattern: /\bbest investment\b/i },
  { label: "guarantee", pattern: /\bguaranteed? (?:return|profit|growth|income)\b/i },
  { label: "guarantee", pattern: /\brisk[- ]free\b/i },
  { label: "guarantee", pattern: /\byou will (?:earn|make|receive|get) \$/i },
  { label: "assured outcome", pattern: /\bis certain to\b/i },
  { label: "named asset class product", pattern: /\b(?:bitcoin|ethereum|crypto(?:currency)?)\b/i },
  { label: "named security", pattern: /\b(?:S&P ?500|NASDAQ|Dow Jones|index fund|ETF|mutual fund)\b/i },
];

/** Ludwitt event names must never be embedded in learner-facing content. */
export const LUDWITT_EVENT_NAMES: readonly string[] = LUDWITT_EVENTS;

/**
 * Collects every learner-facing string in a lab, so a linting test can inspect
 * all of it without knowing the shape of each scenario's data.
 */
export function collectLabText(lab: LabDefinition): string[] {
  const text: string[] = [
    lab.title,
    lab.shortDescription,
    ...lab.objectives,
    lab.concept.summary,
    ...lab.concept.points.flatMap((point) => [point.title, point.body]),
    lab.reflectionPrompt,
  ];

  for (const scenario of lab.scenarios) {
    text.push(scenario.title, scenario.prompt);
    collectStrings(scenario.data, text);
  }

  return text;
}

function collectStrings(value: unknown, into: string[]): void {
  if (typeof value === "string") {
    into.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) collectStrings(entry, into);
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const entry of Object.values(value)) collectStrings(entry, into);
  }
}
