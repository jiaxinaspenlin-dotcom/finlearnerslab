import {
  assertAprPercent,
  assertNonNegativeCents,
  assertWholePeriods,
  roundToCents,
  type Cents,
} from "./money";

/**
 * Compound growth.
 *
 * ## Stated assumptions
 *
 * Every rate passed to this function is a HYPOTHETICAL EDUCATIONAL ASSUMPTION.
 * FinLearnersLab does not forecast returns, and nothing here should be presented to a
 * learner without the assumption shown alongside the number it produced.
 *
 *  * Growth compounds MONTHLY at `annualRatePercent ÷ 12`.
 *  * Contributions are made at the END of each month, so the first contribution
 *    earns no growth in the month it is made.
 *  * The rate is constant. Real returns vary, can be negative, and are not
 *    knowable in advance.
 *  * No tax, no fees, no inflation adjustment.
 *
 * Intermediate months are carried at full precision and rounded to whole cents
 * only when a figure is reported, so a long projection does not accumulate
 * rounding drift month over month.
 */

export interface CompoundGrowthInput {
  readonly initialCents: Cents;
  readonly monthlyContributionCents: Cents;
  /** A HYPOTHETICAL annual rate, as a percent (5 means 5%). */
  readonly annualRatePercent: number;
  readonly years: number;
}

export interface YearlySnapshot {
  readonly year: number;
  readonly balanceCents: Cents;
  readonly contributedCents: Cents;
  readonly growthCents: Cents;
}

export interface CompoundGrowthResult {
  readonly finalBalanceCents: Cents;
  /** Starting amount plus every contribution. Money the learner put in. */
  readonly totalContributedCents: Cents;
  /** Final balance minus what was put in. Can be zero at a zero rate. */
  readonly totalGrowthCents: Cents;
  readonly yearly: readonly YearlySnapshot[];
  /** Echoed back so a caller cannot display a figure without its assumption. */
  readonly assumedAnnualRatePercent: number;
}

export function compoundGrowth(
  input: CompoundGrowthInput,
): CompoundGrowthResult {
  const initial = assertNonNegativeCents(input.initialCents, "initialCents");
  const contribution = assertNonNegativeCents(
    input.monthlyContributionCents,
    "monthlyContributionCents",
  );
  const rate = assertAprPercent(input.annualRatePercent, "annualRatePercent");
  const years = assertWholePeriods(input.years, "years");

  const monthlyRate = rate / 100 / 12;

  let balance = initial;
  let contributed = initial;
  const yearly: YearlySnapshot[] = [];

  for (let year = 1; year <= years; year += 1) {
    for (let month = 0; month < 12; month += 1) {
      balance = balance * (1 + monthlyRate);
      // Contribution lands after growth, so it does not earn in its own month.
      balance += contribution;
      contributed += contribution;
    }

    const balanceCents = roundToCents(balance);
    yearly.push({
      year,
      balanceCents,
      contributedCents: contributed,
      growthCents: balanceCents - contributed,
    });
  }

  const finalBalanceCents = roundToCents(balance);

  return {
    finalBalanceCents,
    totalContributedCents: contributed,
    totalGrowthCents: finalBalanceCents - contributed,
    yearly,
    assumedAnnualRatePercent: rate,
  };
}

/**
 * Runs the same contribution plan over several hypothetical rates.
 *
 * Used to show a RANGE rather than a single figure, which is the honest way to
 * present anything with investment risk in it. A single number invites a learner
 * to read a projection as a promise.
 */
export function compoundGrowthRange(
  input: Omit<CompoundGrowthInput, "annualRatePercent">,
  annualRatePercents: readonly number[],
): ReadonlyArray<{ ratePercent: number; result: CompoundGrowthResult }> {
  return annualRatePercents.map((ratePercent) => ({
    ratePercent,
    result: compoundGrowth({ ...input, annualRatePercent: ratePercent }),
  }));
}
