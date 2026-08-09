import { labContentSchema } from "../schema";
import type { LabDefinition, Scenario } from "../types";

import { buildABudget } from "./01-build-a-budget";
import { buildYourSafetyNet } from "./02-safety-net";
import { understandTheCostOfDebt } from "./03-cost-of-debt";
import { makeYourMoneyWork } from "./04-make-your-money-work";

/**
 * The lab registry — FinLearnersLab's learning content, and the source of truth for it.
 *
 * Content is validated HERE, at module load. A malformed lab throws on import,
 * which fails the build and every test rather than rendering an empty page.
 *
 * Safe to import from client components: it contains teaching text, scenario data,
 * and pure evaluation functions, but no configuration and no credentials.
 */

const ALL_LABS: readonly LabDefinition[] = [
  buildABudget,
  buildYourSafetyNet,
  understandTheCostOfDebt,
  makeYourMoneyWork,
];

function validateRegistry(labs: readonly LabDefinition[]): readonly LabDefinition[] {
  const seenLabSlugs = new Set<string>();
  const seenOrders = new Set<number>();

  for (const lab of labs) {
    const parsed = labContentSchema.safeParse(lab);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ");
      throw new Error(`Lab content "${lab.slug}" is invalid — ${issues}`);
    }

    if (seenLabSlugs.has(lab.slug)) {
      throw new Error(`Duplicate lab slug "${lab.slug}"`);
    }
    seenLabSlugs.add(lab.slug);

    if (seenOrders.has(lab.order)) {
      throw new Error(`Duplicate lab order ${lab.order} at "${lab.slug}"`);
    }
    seenOrders.add(lab.order);

    // Every lab must be completable, and completion requires an attempt on each
    // required scenario — so a lab with none could never be finished.
    if (!lab.scenarios.some((scenario) => scenario.required)) {
      throw new Error(`Lab "${lab.slug}" has no required scenario`);
    }

    const seenScenarioSlugs = new Set<string>();
    const seenScenarioOrders = new Set<number>();
    for (const scenario of lab.scenarios) {
      if (seenScenarioSlugs.has(scenario.slug)) {
        throw new Error(
          `Duplicate scenario slug "${scenario.slug}" in lab "${lab.slug}"`,
        );
      }
      seenScenarioSlugs.add(scenario.slug);

      if (seenScenarioOrders.has(scenario.order)) {
        throw new Error(
          `Duplicate scenario order ${scenario.order} in lab "${lab.slug}"`,
        );
      }
      seenScenarioOrders.add(scenario.order);
    }
  }

  // Deterministic order, so the UI, the seed, and progress all agree.
  return [...labs].sort((a, b) => a.order - b.order);
}

export const LABS: readonly LabDefinition[] = validateRegistry(ALL_LABS);

/** Published labs, in teaching order. */
export const PUBLISHED_LABS: readonly LabDefinition[] = LABS.filter(
  (lab) => lab.published,
);

export function getLab(slug: string): LabDefinition | undefined {
  return LABS.find((lab) => lab.slug === slug);
}

export function getPublishedLab(slug: string): LabDefinition | undefined {
  return PUBLISHED_LABS.find((lab) => lab.slug === slug);
}

export function getScenario(
  labSlug: string,
  scenarioSlug: string,
): { lab: LabDefinition; scenario: Scenario } | undefined {
  const lab = getPublishedLab(labSlug);
  if (!lab) return undefined;

  const scenario = lab.scenarios.find(
    (candidate) => candidate.slug === scenarioSlug,
  );
  if (!scenario) return undefined;

  return { lab, scenario };
}

/** Scenarios that must be attempted before a lab can be completed. */
export function requiredScenarioSlugs(lab: LabDefinition): readonly string[] {
  return lab.scenarios
    .filter((scenario) => scenario.required)
    .map((scenario) => scenario.slug);
}

export type { LabDefinition, Scenario };
