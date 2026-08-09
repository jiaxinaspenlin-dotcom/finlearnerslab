import {
  assertAprPercent,
  assertNonNegativeCents,
  roundToCents,
  type Cents,
} from "./money";

/**
 * Debt cost and repayment.
 *
 * ## Stated assumptions
 *
 * These are simplifications, and FinLearnersLab shows them to the learner rather than
 * hiding them behind a confident-looking number:
 *
 *  * The monthly rate is the NOMINAL periodic rate, `APR ÷ 12`. It is not an
 *    effective annual rate, and it does not compound daily as many real cards do.
 *  * Interest accrues once per month, on the balance carried into that month, and
 *    is rounded to whole cents at that point.
 *  * The payment is made after interest accrues.
 *  * No fees, no penalty rates, no rate changes, no promotional periods, and no
 *    new borrowing during repayment.
 *
 * A real statement will differ. The purpose here is to make the SHAPE of debt
 * cost legible, not to reproduce a lender's ledger.
 */

/** Hard stop for the month-by-month simulation: 100 years. */
export const MAX_PAYOFF_MONTHS = 1200;

/**
 * Converts an APR percent to a nominal monthly rate.
 *
 * `aprToMonthlyRate(12)` is `0.01` — one percent per month. See the assumptions
 * above for why this is `APR ÷ 12` rather than `(1 + APR)^(1/12) − 1`.
 */
export function aprToMonthlyRate(aprPercent: number): number {
  return assertAprPercent(aprPercent) / 100 / 12;
}

/** Interest accrued in one month on a balance, rounded to whole cents. */
export function monthlyInterest(balanceCents: Cents, aprPercent: number): Cents {
  const balance = assertNonNegativeCents(balanceCents, "balanceCents");
  return roundToCents(balance * aprToMonthlyRate(aprPercent));
}

export interface PayoffInput {
  readonly balanceCents: Cents;
  readonly aprPercent: number;
  readonly monthlyPaymentCents: Cents;
}

export type PayoffOutcome =
  /** The balance reaches zero within the iteration cap. */
  | {
      readonly amortizes: true;
      readonly months: number;
      readonly totalInterestCents: Cents;
      readonly totalPaidCents: Cents;
      readonly finalPaymentCents: Cents;
      readonly firstMonthInterestCents: Cents;
    }
  /** The balance never reaches zero. */
  | {
      readonly amortizes: false;
      readonly reason: "PAYMENT_DOES_NOT_COVER_INTEREST" | "EXCEEDED_ITERATION_CAP";
      readonly firstMonthInterestCents: Cents;
      readonly monthsSimulated: number;
      readonly shortfallPerMonthCents: Cents;
    };

/**
 * Simulates repayment month by month.
 *
 * The important teaching case is the one this returns explicitly rather than
 * looping on: when the payment is less than or equal to the monthly interest,
 * the balance never falls. Reporting "never" honestly is the lesson; a very large
 * number of months would imply the debt eventually clears, which is false.
 */
export function simulatePayoff(input: PayoffInput): PayoffOutcome {
  const startingBalance = assertNonNegativeCents(
    input.balanceCents,
    "balanceCents",
  );
  const payment = assertNonNegativeCents(
    input.monthlyPaymentCents,
    "monthlyPaymentCents",
  );
  assertAprPercent(input.aprPercent);

  const firstMonthInterestCents = monthlyInterest(startingBalance, input.aprPercent);

  // Nothing owed: already paid off, at no cost.
  if (startingBalance === 0) {
    return {
      amortizes: true,
      months: 0,
      totalInterestCents: 0,
      totalPaidCents: 0,
      finalPaymentCents: 0,
      firstMonthInterestCents: 0,
    };
  }

  // A payment that does not exceed the interest never reduces the principal.
  // Equality counts: paying exactly the interest holds the balance forever.
  if (payment <= firstMonthInterestCents) {
    return {
      amortizes: false,
      reason: "PAYMENT_DOES_NOT_COVER_INTEREST",
      firstMonthInterestCents,
      monthsSimulated: 0,
      shortfallPerMonthCents: firstMonthInterestCents - payment,
    };
  }

  let balance = startingBalance;
  let totalInterestCents = 0;
  let totalPaidCents = 0;
  let months = 0;
  let finalPaymentCents = 0;

  while (balance > 0 && months < MAX_PAYOFF_MONTHS) {
    const interest = monthlyInterest(balance, input.aprPercent);
    balance += interest;
    totalInterestCents += interest;
    months += 1;

    if (payment >= balance) {
      // Final month: pay only what remains.
      finalPaymentCents = balance;
      totalPaidCents += balance;
      balance = 0;
      break;
    }

    balance -= payment;
    totalPaidCents += payment;
  }

  if (balance > 0) {
    // Only reachable if rounding stalls progress; the guard above catches the
    // ordinary case. Kept so the function can never loop forever.
    return {
      amortizes: false,
      reason: "EXCEEDED_ITERATION_CAP",
      firstMonthInterestCents,
      monthsSimulated: months,
      shortfallPerMonthCents: 0,
    };
  }

  return {
    amortizes: true,
    months,
    totalInterestCents,
    totalPaidCents,
    finalPaymentCents,
    firstMonthInterestCents,
  };
}

/**
 * Total interest paid over the life of the debt.
 *
 * Returns `null` when the balance never amortises — there is no total, because
 * the interest never stops. Callers must handle that rather than being handed a
 * number that implies an end.
 */
export function totalInterest(input: PayoffInput): Cents | null {
  const outcome = simulatePayoff(input);
  return outcome.amortizes ? outcome.totalInterestCents : null;
}

/**
 * The balance at the end of each month, sampled down to at most `maxPoints`.
 *
 * Separate from `simulatePayoff` so the common path never carries a long array,
 * and additive: it changes no existing behaviour. Sampling keeps a 30-year
 * payoff renderable without shipping 360 points to the browser.
 *
 * Returns an empty array when the balance never amortises — there is no curve to
 * draw, and drawing a truncated one would imply an end that does not exist.
 */
export function payoffBalanceSeries(
  input: PayoffInput,
  maxPoints = 48,
): ReadonlyArray<{ readonly month: number; readonly balanceCents: Cents }> {
  const outcome = simulatePayoff(input);
  if (!outcome.amortizes) return [];

  const startingBalance = input.balanceCents;
  const payment = input.monthlyPaymentCents;

  const points: Array<{ month: number; balanceCents: Cents }> = [
    { month: 0, balanceCents: startingBalance },
  ];

  let balance = startingBalance;
  for (let month = 1; month <= outcome.months; month += 1) {
    balance += monthlyInterest(balance, input.aprPercent);
    balance = payment >= balance ? 0 : balance - payment;
    points.push({ month, balanceCents: balance });
    if (balance === 0) break;
  }

  if (points.length <= maxPoints) return points;

  // Even sampling, always keeping the first and last points.
  const step = (points.length - 1) / (maxPoints - 1);
  const sampled: Array<{ month: number; balanceCents: Cents }> = [];
  for (let i = 0; i < maxPoints; i += 1) {
    sampled.push(points[Math.round(i * step)] ?? points[points.length - 1]!);
  }
  return sampled;
}

export interface PaymentComparison {
  readonly base: PayoffOutcome;
  readonly increased: PayoffOutcome;
  readonly increaseCents: Cents;
  /** Positive when the larger payment clears the balance sooner. */
  readonly monthsSaved: number | null;
  /** Positive when the larger payment costs less interest overall. */
  readonly interestSavedCents: Cents | null;
}

/**
 * Compares a repayment plan against the same plan with a larger monthly payment.
 *
 * This is the single most useful thing to show about debt: the non-linear effect
 * of paying a little more each month.
 */
export function comparePaymentIncrease(
  input: PayoffInput,
  increaseCents: Cents,
): PaymentComparison {
  const increase = assertNonNegativeCents(increaseCents, "increaseCents");

  const base = simulatePayoff(input);
  const increased = simulatePayoff({
    ...input,
    monthlyPaymentCents: input.monthlyPaymentCents + increase,
  });

  const bothAmortize = base.amortizes && increased.amortizes;

  return {
    base,
    increased,
    increaseCents: increase,
    monthsSaved: bothAmortize ? base.months - increased.months : null,
    interestSavedCents: bothAmortize
      ? base.totalInterestCents - increased.totalInterestCents
      : null,
  };
}
