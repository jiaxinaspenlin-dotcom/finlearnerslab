import {
  assertCents,
  assertNonNegativeCents,
  type Cents,
} from "./money";

/**
 * Budget arithmetic.
 *
 * These functions describe an allocation; they do not score it. FinLearnersLab
 * deliberately has no "correct" budget percentage — what a given share of income
 * means depends on the income, the obligations, and the person. The teaching
 * happens by stating consequences, which is the scenario's job, not this file's.
 */

export interface BudgetTotals {
  /** Sum of every category allocation. */
  readonly totalAllocatedCents: Cents;
  /** Sum of categories the scenario marks as fixed. */
  readonly fixedCents: Cents;
  /** Sum of categories the scenario marks as variable. */
  readonly variableCents: Cents;
}

/**
 * Sums an allocation, split by whichever categories the caller identifies as
 * fixed. The fixed/variable split is scenario data, not a property of the maths.
 */
export function budgetTotals(
  allocations: Readonly<Record<string, Cents>>,
  fixedCategoryKeys: readonly string[] = [],
): BudgetTotals {
  const fixed = new Set(fixedCategoryKeys);

  let totalAllocatedCents = 0;
  let fixedCents = 0;
  let variableCents = 0;

  for (const [key, value] of Object.entries(allocations)) {
    const amount = assertNonNegativeCents(value, `allocations.${key}`);
    totalAllocatedCents += amount;
    if (fixed.has(key)) {
      fixedCents += amount;
    } else {
      variableCents += amount;
    }
  }

  return { totalAllocatedCents, fixedCents, variableCents };
}

/**
 * What is left after allocating.
 *
 * A NEGATIVE result means the plan spends more than it takes in — that is a
 * meaningful, teachable outcome, so it is returned rather than clamped to zero.
 */
export function remainingCash(
  monthlyIncomeCents: Cents,
  totalAllocatedCents: Cents,
): Cents {
  const income = assertNonNegativeCents(monthlyIncomeCents, "monthlyIncomeCents");
  const allocated = assertNonNegativeCents(
    totalAllocatedCents,
    "totalAllocatedCents",
  );
  return income - allocated;
}

/**
 * Each category's share of a total, as a fraction between 0 and 1.
 *
 * Returns fractions rather than rounded percentages so that no precision is lost
 * before display; rounding is a presentation decision made once, at the edge, by
 * `sharePercent`.
 *
 * A total of zero yields zero shares rather than a division by zero — with
 * nothing allocated, every share genuinely is nothing.
 */
export function categoryShares(
  allocations: Readonly<Record<string, Cents>>,
  totalCents: Cents,
): Record<string, number> {
  const total = assertCents(totalCents, "totalCents");
  const shares: Record<string, number> = {};

  for (const [key, value] of Object.entries(allocations)) {
    const amount = assertNonNegativeCents(value, `allocations.${key}`);
    shares[key] = total === 0 ? 0 : amount / total;
  }

  return shares;
}

/**
 * A fraction as a percentage, rounded half away from zero to `decimals` places.
 *
 * Shares are rounded independently, so a set of them may not sum to exactly 100%.
 * That is expected and is why FinLearnersLab always shows the underlying amounts too.
 */
export function sharePercent(fraction: number, decimals = 1): number {
  if (!Number.isFinite(fraction)) return 0;
  const factor = 10 ** decimals;
  const scaled = fraction * 100 * factor;
  const rounded = scaled >= 0
    ? Math.floor(scaled + 0.5)
    : -Math.floor(-scaled + 0.5);
  return rounded / factor;
}
