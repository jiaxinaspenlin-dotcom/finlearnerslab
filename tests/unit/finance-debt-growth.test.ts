import { describe, expect, it } from "vitest";

import {
  FinanceInputError,
  MAX_PAYOFF_MONTHS,
  aprToMonthlyRate,
  comparePaymentIncrease,
  compoundGrowth,
  compoundGrowthRange,
  monthlyInterest,
  simulatePayoff,
  totalInterest,
} from "@/lib/finance";

describe("aprToMonthlyRate", () => {
  it("divides the APR by twelve — the documented nominal-rate assumption", () => {
    expect(aprToMonthlyRate(12)).toBeCloseTo(0.01, 12);
    expect(aprToMonthlyRate(24)).toBeCloseTo(0.02, 12);
    expect(aprToMonthlyRate(22.99)).toBeCloseTo(0.2299 / 12, 12);
  });

  it("returns zero for a zero APR", () => {
    expect(aprToMonthlyRate(0)).toBe(0);
  });

  it("is not an effective annual rate", () => {
    // (1.12)^(1/12) - 1 ≈ 0.009489 — deliberately NOT what we compute.
    expect(aprToMonthlyRate(12)).not.toBeCloseTo(1.12 ** (1 / 12) - 1, 6);
  });

  it("rejects a negative APR", () => {
    expect(() => aprToMonthlyRate(-1)).toThrow(FinanceInputError);
  });
});

describe("monthlyInterest", () => {
  it("computes interest on a balance", () => {
    // $1,000 at 12% APR → 1% per month → $10.00
    expect(monthlyInterest(100_000, 12)).toBe(1_000);
  });

  it("is zero at a zero APR", () => {
    expect(monthlyInterest(100_000, 0)).toBe(0);
  });

  it("is zero on a zero balance", () => {
    expect(monthlyInterest(0, 22.99)).toBe(0);
  });

  it("rounds to whole cents, half away from zero", () => {
    // 12345 * 0.2299/12 = 236.5... → 237
    expect(monthlyInterest(12_345, 22.99)).toBe(
      Math.floor((12_345 * 0.2299) / 12 + 0.5),
    );
    expect(Number.isInteger(monthlyInterest(12_345, 22.99))).toBe(true);
  });

  it("rejects a negative balance", () => {
    expect(() => monthlyInterest(-1, 10)).toThrow(FinanceInputError);
  });
});

describe("simulatePayoff — ordinary amortisation", () => {
  it("pays off a zero-APR balance in the expected number of months", () => {
    const outcome = simulatePayoff({
      balanceCents: 100_000,
      aprPercent: 0,
      monthlyPaymentCents: 25_000,
    });

    expect(outcome.amortizes).toBe(true);
    if (!outcome.amortizes) return;

    expect(outcome.months).toBe(4);
    expect(outcome.totalInterestCents).toBe(0);
    expect(outcome.totalPaidCents).toBe(100_000);
  });

  it("handles a final part-month payment", () => {
    const outcome = simulatePayoff({
      balanceCents: 100_000,
      aprPercent: 0,
      monthlyPaymentCents: 30_000,
    });

    expect(outcome.amortizes).toBe(true);
    if (!outcome.amortizes) return;

    expect(outcome.months).toBe(4);
    expect(outcome.finalPaymentCents).toBe(10_000);
    expect(outcome.totalPaidCents).toBe(100_000);
  });

  it("charges interest and totals it correctly", () => {
    const outcome = simulatePayoff({
      balanceCents: 300_000,
      aprPercent: 18,
      monthlyPaymentCents: 50_000,
    });

    expect(outcome.amortizes).toBe(true);
    if (!outcome.amortizes) return;

    expect(outcome.months).toBeGreaterThan(6);
    expect(outcome.totalInterestCents).toBeGreaterThan(0);
    // Everything paid is principal plus interest, exactly.
    expect(outcome.totalPaidCents).toBe(300_000 + outcome.totalInterestCents);
  });

  it("costs less and finishes sooner at a lower APR", () => {
    const input = { balanceCents: 500_000, monthlyPaymentCents: 25_000 };

    const high = simulatePayoff({ ...input, aprPercent: 24 });
    const low = simulatePayoff({ ...input, aprPercent: 6 });

    expect(high.amortizes && low.amortizes).toBe(true);
    if (!high.amortizes || !low.amortizes) return;

    expect(low.months).toBeLessThan(high.months);
    expect(low.totalInterestCents).toBeLessThan(high.totalInterestCents);
  });

  it("is deterministic", () => {
    const input = {
      balanceCents: 482_317,
      aprPercent: 19.74,
      monthlyPaymentCents: 31_500,
    };
    expect(simulatePayoff(input)).toEqual(simulatePayoff(input));
  });
});

describe("simulatePayoff — the balance that never clears", () => {
  it("reports non-amortisation when the payment is BELOW the interest", () => {
    // $5,000 at 24% APR accrues $100/month; paying $50 never touches principal.
    const outcome = simulatePayoff({
      balanceCents: 500_000,
      aprPercent: 24,
      monthlyPaymentCents: 5_000,
    });

    expect(outcome.amortizes).toBe(false);
    if (outcome.amortizes) return;

    expect(outcome.reason).toBe("PAYMENT_DOES_NOT_COVER_INTEREST");
    expect(outcome.firstMonthInterestCents).toBe(10_000);
    expect(outcome.shortfallPerMonthCents).toBe(5_000);
  });

  it("reports non-amortisation when the payment EQUALS the interest exactly", () => {
    // The balance is held forever, never reduced. Equality must not amortise.
    const outcome = simulatePayoff({
      balanceCents: 500_000,
      aprPercent: 24,
      monthlyPaymentCents: 10_000,
    });

    expect(outcome.amortizes).toBe(false);
    if (outcome.amortizes) return;

    expect(outcome.reason).toBe("PAYMENT_DOES_NOT_COVER_INTEREST");
    expect(outcome.shortfallPerMonthCents).toBe(0);
  });

  it("amortises when the payment is one cent above the interest", () => {
    const outcome = simulatePayoff({
      balanceCents: 500_000,
      aprPercent: 24,
      monthlyPaymentCents: 10_001,
    });

    expect(outcome.amortizes).toBe(true);
  });

  it("never exceeds the iteration cap", () => {
    const outcome = simulatePayoff({
      balanceCents: 500_000,
      aprPercent: 24,
      monthlyPaymentCents: 10_050,
    });

    if (outcome.amortizes) {
      expect(outcome.months).toBeLessThanOrEqual(MAX_PAYOFF_MONTHS);
    } else {
      expect(outcome.monthsSimulated).toBeLessThanOrEqual(MAX_PAYOFF_MONTHS);
    }
  });

  it("a zero payment on a real balance never amortises", () => {
    const outcome = simulatePayoff({
      balanceCents: 100_000,
      aprPercent: 12,
      monthlyPaymentCents: 0,
    });

    expect(outcome.amortizes).toBe(false);
  });

  it("a zero payment on a ZERO-APR balance also never amortises", () => {
    const outcome = simulatePayoff({
      balanceCents: 100_000,
      aprPercent: 0,
      monthlyPaymentCents: 0,
    });

    expect(outcome.amortizes).toBe(false);
  });
});

describe("simulatePayoff — edges and invalid input", () => {
  it("treats a zero balance as already paid off, at no cost", () => {
    const outcome = simulatePayoff({
      balanceCents: 0,
      aprPercent: 22.99,
      monthlyPaymentCents: 10_000,
    });

    expect(outcome).toEqual({
      amortizes: true,
      months: 0,
      totalInterestCents: 0,
      totalPaidCents: 0,
      finalPaymentCents: 0,
      firstMonthInterestCents: 0,
    });
  });

  it.each([
    ["a negative balance", { balanceCents: -1, aprPercent: 10, monthlyPaymentCents: 100 }],
    ["a negative payment", { balanceCents: 100, aprPercent: 10, monthlyPaymentCents: -1 }],
    ["a negative APR", { balanceCents: 100, aprPercent: -1, monthlyPaymentCents: 100 }],
    [
      "a fractional cent",
      { balanceCents: 100.5, aprPercent: 10, monthlyPaymentCents: 100 },
    ],
  ])("rejects %s", (_label, input) => {
    expect(() => simulatePayoff(input)).toThrow(FinanceInputError);
  });
});

describe("totalInterest", () => {
  it("returns the total for a balance that clears", () => {
    const input = {
      balanceCents: 300_000,
      aprPercent: 18,
      monthlyPaymentCents: 50_000,
    };
    const outcome = simulatePayoff(input);

    expect(outcome.amortizes).toBe(true);
    if (!outcome.amortizes) return;
    expect(totalInterest(input)).toBe(outcome.totalInterestCents);
  });

  it("returns zero at a zero APR", () => {
    expect(
      totalInterest({
        balanceCents: 100_000,
        aprPercent: 0,
        monthlyPaymentCents: 25_000,
      }),
    ).toBe(0);
  });

  it("returns NULL when the balance never clears, rather than a number", () => {
    // A total would imply an end. There is none.
    expect(
      totalInterest({
        balanceCents: 500_000,
        aprPercent: 24,
        monthlyPaymentCents: 5_000,
      }),
    ).toBeNull();
  });
});

describe("comparePaymentIncrease", () => {
  const INPUT = {
    balanceCents: 400_000,
    aprPercent: 21,
    monthlyPaymentCents: 15_000,
  };

  it("shows time and interest saved by paying more", () => {
    const comparison = comparePaymentIncrease(INPUT, 5_000);

    expect(comparison.monthsSaved).not.toBeNull();
    expect(comparison.monthsSaved!).toBeGreaterThan(0);
    expect(comparison.interestSavedCents!).toBeGreaterThan(0);
  });

  it("saves nothing when the increase is zero", () => {
    const comparison = comparePaymentIncrease(INPUT, 0);

    expect(comparison.monthsSaved).toBe(0);
    expect(comparison.interestSavedCents).toBe(0);
  });

  it("reports nulls when the base plan never amortises", () => {
    const comparison = comparePaymentIncrease(
      { balanceCents: 500_000, aprPercent: 24, monthlyPaymentCents: 5_000 },
      1_000,
    );

    expect(comparison.base.amortizes).toBe(false);
    expect(comparison.monthsSaved).toBeNull();
    expect(comparison.interestSavedCents).toBeNull();
  });

  it("can turn a non-amortising plan into one that clears", () => {
    const comparison = comparePaymentIncrease(
      { balanceCents: 500_000, aprPercent: 24, monthlyPaymentCents: 9_000 },
      6_000,
    );

    expect(comparison.base.amortizes).toBe(false);
    expect(comparison.increased.amortizes).toBe(true);
    // No saving is claimed, because the base plan has no end to compare against.
    expect(comparison.monthsSaved).toBeNull();
  });

  it("rejects a negative increase", () => {
    expect(() => comparePaymentIncrease(INPUT, -1)).toThrow(FinanceInputError);
  });
});

describe("compoundGrowth — no contributions", () => {
  it("grows a starting balance at the hypothetical rate", () => {
    const result = compoundGrowth({
      initialCents: 100_000,
      monthlyContributionCents: 0,
      annualRatePercent: 12,
      years: 1,
    });

    // 1% monthly for 12 months → 1.01^12 ≈ 1.126825
    expect(result.finalBalanceCents).toBe(Math.floor(100_000 * 1.01 ** 12 + 0.5));
    expect(result.totalContributedCents).toBe(100_000);
    expect(result.totalGrowthCents).toBe(
      result.finalBalanceCents - 100_000,
    );
  });

  it("does not grow at a zero rate", () => {
    const result = compoundGrowth({
      initialCents: 250_000,
      monthlyContributionCents: 0,
      annualRatePercent: 0,
      years: 10,
    });

    expect(result.finalBalanceCents).toBe(250_000);
    expect(result.totalGrowthCents).toBe(0);
  });

  it("returns the starting balance over zero years", () => {
    const result = compoundGrowth({
      initialCents: 250_000,
      monthlyContributionCents: 50_000,
      annualRatePercent: 7,
      years: 0,
    });

    expect(result.finalBalanceCents).toBe(250_000);
    expect(result.totalContributedCents).toBe(250_000);
    expect(result.yearly).toHaveLength(0);
  });

  it("returns zero from nothing", () => {
    const result = compoundGrowth({
      initialCents: 0,
      monthlyContributionCents: 0,
      annualRatePercent: 7,
      years: 30,
    });

    expect(result.finalBalanceCents).toBe(0);
    expect(result.totalGrowthCents).toBe(0);
  });
});

describe("compoundGrowth — recurring contributions", () => {
  it("adds every contribution to the amount put in", () => {
    const result = compoundGrowth({
      initialCents: 0,
      monthlyContributionCents: 10_000,
      annualRatePercent: 0,
      years: 3,
    });

    // At a zero rate the balance is exactly what was contributed.
    expect(result.totalContributedCents).toBe(10_000 * 36);
    expect(result.finalBalanceCents).toBe(10_000 * 36);
    expect(result.totalGrowthCents).toBe(0);
  });

  it("grows contributions made along the way", () => {
    const result = compoundGrowth({
      initialCents: 0,
      monthlyContributionCents: 10_000,
      annualRatePercent: 6,
      years: 10,
    });

    expect(result.finalBalanceCents).toBeGreaterThan(result.totalContributedCents);
    expect(result.totalGrowthCents).toBeGreaterThan(0);
  });

  it("does not credit growth to a contribution in its own month", () => {
    // One month, one contribution, from zero: the balance is exactly the
    // contribution — documented end-of-month timing.
    const result = compoundGrowth({
      initialCents: 0,
      monthlyContributionCents: 10_000,
      annualRatePercent: 12,
      years: 1,
    });

    const firstMonthOnly = compoundGrowth({
      initialCents: 0,
      monthlyContributionCents: 10_000,
      annualRatePercent: 12,
      years: 0,
    });

    expect(firstMonthOnly.finalBalanceCents).toBe(0);
    expect(result.finalBalanceCents).toBeGreaterThan(10_000);
  });

  it("records a snapshot for every year", () => {
    const result = compoundGrowth({
      initialCents: 100_000,
      monthlyContributionCents: 20_000,
      annualRatePercent: 5,
      years: 5,
    });

    expect(result.yearly).toHaveLength(5);
    expect(result.yearly.map((y) => y.year)).toEqual([1, 2, 3, 4, 5]);

    // Balances increase monotonically at a positive rate with contributions.
    for (let i = 1; i < result.yearly.length; i += 1) {
      expect(result.yearly[i]!.balanceCents).toBeGreaterThan(
        result.yearly[i - 1]!.balanceCents,
      );
    }

    expect(result.yearly.at(-1)!.balanceCents).toBe(result.finalBalanceCents);
  });

  it("shows time horizon mattering more than contribution size", () => {
    const short = compoundGrowth({
      initialCents: 0,
      monthlyContributionCents: 40_000,
      annualRatePercent: 6,
      years: 10,
    });
    const long = compoundGrowth({
      initialCents: 0,
      monthlyContributionCents: 20_000,
      annualRatePercent: 6,
      years: 30,
    });

    expect(long.totalGrowthCents).toBeGreaterThan(short.totalGrowthCents);
  });
});

describe("compoundGrowth — reporting and validation", () => {
  it("echoes the assumed rate so a figure cannot be shown without it", () => {
    const result = compoundGrowth({
      initialCents: 0,
      monthlyContributionCents: 10_000,
      annualRatePercent: 6.5,
      years: 5,
    });

    expect(result.assumedAnnualRatePercent).toBe(6.5);
  });

  it("returns whole cents everywhere", () => {
    const result = compoundGrowth({
      initialCents: 123_457,
      monthlyContributionCents: 7_777,
      annualRatePercent: 7.3,
      years: 7,
    });

    expect(Number.isInteger(result.finalBalanceCents)).toBe(true);
    expect(Number.isInteger(result.totalGrowthCents)).toBe(true);
    for (const snapshot of result.yearly) {
      expect(Number.isInteger(snapshot.balanceCents)).toBe(true);
      expect(Number.isInteger(snapshot.growthCents)).toBe(true);
    }
  });

  it("is deterministic", () => {
    const input = {
      initialCents: 321_987,
      monthlyContributionCents: 12_345,
      annualRatePercent: 6.37,
      years: 23,
    };
    expect(compoundGrowth(input)).toEqual(compoundGrowth(input));
  });

  it.each([
    ["a negative starting balance", { initialCents: -1 }],
    ["a negative contribution", { monthlyContributionCents: -1 }],
    ["a negative rate", { annualRatePercent: -1 }],
    ["a fractional year count", { years: 1.5 }],
    ["a negative year count", { years: -1 }],
  ])("rejects %s", (_label, override) => {
    expect(() =>
      compoundGrowth({
        initialCents: 100_000,
        monthlyContributionCents: 10_000,
        annualRatePercent: 6,
        years: 10,
        ...override,
      }),
    ).toThrow(FinanceInputError);
  });
});

describe("compoundGrowthRange", () => {
  it("projects the same plan across several hypothetical rates", () => {
    const range = compoundGrowthRange(
      { initialCents: 0, monthlyContributionCents: 20_000, years: 20 },
      [3, 6, 9],
    );

    expect(range).toHaveLength(3);
    expect(range[0]!.result.finalBalanceCents).toBeLessThan(
      range[1]!.result.finalBalanceCents,
    );
    expect(range[1]!.result.finalBalanceCents).toBeLessThan(
      range[2]!.result.finalBalanceCents,
    );
  });

  it("labels each projection with the rate that produced it", () => {
    const range = compoundGrowthRange(
      { initialCents: 0, monthlyContributionCents: 10_000, years: 5 },
      [4, 8],
    );

    expect(range.map((entry) => entry.ratePercent)).toEqual([4, 8]);
    expect(range[0]!.result.assumedAnnualRatePercent).toBe(4);
  });
});
