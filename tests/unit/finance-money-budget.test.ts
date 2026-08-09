import { describe, expect, it } from "vitest";

import {
  FinanceInputError,
  assertAprPercent,
  assertCents,
  assertNonNegativeCents,
  assertWholePeriods,
  budgetTotals,
  categoryShares,
  formatCents,
  remainingCash,
  roundToCents,
  sharePercent,
} from "@/lib/finance";

describe("roundToCents", () => {
  it.each([
    [0, 0],
    [1.4, 1],
    [1.5, 2],
    [1.6, 2],
    [2.5, 3],
    [0.5, 1],
    [0.49999, 0],
  ])("rounds %p to %p (half away from zero)", (input, expected) => {
    expect(roundToCents(input)).toBe(expected);
  });

  it.each([
    [-1.4, -1],
    [-1.5, -2],
    [-2.5, -3],
    [-0.5, -1],
  ])("rounds %p to %p rather than toward +infinity", (input, expected) => {
    // Math.round(-1.5) is -1, which would bias negative amounts. Ours does not.
    expect(roundToCents(input)).toBe(expected);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects %p",
    (value) => {
      expect(() => roundToCents(value)).toThrow(FinanceInputError);
    },
  );
});

describe("input validation", () => {
  it("accepts whole cents", () => {
    expect(assertCents(1234, "x")).toBe(1234);
    expect(assertCents(-500, "x")).toBe(-500);
  });

  it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects %p as cents",
    (value) => {
      expect(() => assertCents(value, "x")).toThrow(FinanceInputError);
    },
  );

  it("rejects a negative amount where one cannot make sense", () => {
    expect(() => assertNonNegativeCents(-1, "income")).toThrow(/income/);
  });

  it("accepts a zero APR and rejects a negative one", () => {
    expect(assertAprPercent(0)).toBe(0);
    expect(() => assertAprPercent(-0.1)).toThrow(FinanceInputError);
  });

  it("rejects an APR that looks like a fraction rather than a percent", () => {
    // A caller passing 0.2299 for 22.99% cannot be detected; passing 2299 can.
    expect(() => assertAprPercent(2299)).toThrow(/percent/);
  });

  it.each([-1, 1.5, Number.NaN])("rejects %p as a period count", (value) => {
    expect(() => assertWholePeriods(value, "years")).toThrow(FinanceInputError);
  });
});

describe("budgetTotals", () => {
  const ALLOCATION = {
    housing: 150_000,
    utilities: 18_000,
    groceries: 45_000,
    transportation: 22_000,
    insurance: 14_000,
    entertainment: 12_000,
    emergency_savings: 20_000,
    debt_repayment: 25_000,
    discretionary: 9_000,
  };

  const FIXED = ["housing", "utilities", "insurance"];

  it("sums every allocation", () => {
    expect(budgetTotals(ALLOCATION).totalAllocatedCents).toBe(315_000);
  });

  it("splits fixed from variable using the scenario's own classification", () => {
    const totals = budgetTotals(ALLOCATION, FIXED);

    expect(totals.fixedCents).toBe(182_000);
    expect(totals.variableCents).toBe(133_000);
    expect(totals.fixedCents + totals.variableCents).toBe(
      totals.totalAllocatedCents,
    );
  });

  it("treats an empty allocation as zero", () => {
    expect(budgetTotals({})).toEqual({
      totalAllocatedCents: 0,
      fixedCents: 0,
      variableCents: 0,
    });
  });

  it("rejects a negative allocation and names the category", () => {
    expect(() => budgetTotals({ housing: -1 })).toThrow(/allocations.housing/);
  });

  it("rejects a fractional cent", () => {
    expect(() => budgetTotals({ housing: 100.5 })).toThrow(FinanceInputError);
  });
});

describe("remainingCash", () => {
  it("returns what is left over", () => {
    expect(remainingCash(400_000, 315_000)).toBe(85_000);
  });

  it("returns exactly zero for a fully allocated budget", () => {
    expect(remainingCash(400_000, 400_000)).toBe(0);
  });

  it("returns a NEGATIVE amount when overspent rather than clamping", () => {
    // Overspending is a teachable outcome, not an error to hide.
    expect(remainingCash(300_000, 315_000)).toBe(-15_000);
  });

  it("handles zero income", () => {
    expect(remainingCash(0, 0)).toBe(0);
    expect(remainingCash(0, 5_000)).toBe(-5_000);
  });

  it("rejects negative income", () => {
    expect(() => remainingCash(-1, 0)).toThrow(/monthlyIncomeCents/);
  });
});

describe("categoryShares", () => {
  it("returns each category's fraction of the total", () => {
    const shares = categoryShares({ a: 25_000, b: 75_000 }, 100_000);

    expect(shares["a"]).toBeCloseTo(0.25, 10);
    expect(shares["b"]).toBeCloseTo(0.75, 10);
  });

  it("returns zero shares for a zero total rather than dividing by zero", () => {
    const shares = categoryShares({ a: 0, b: 0 }, 0);

    expect(shares["a"]).toBe(0);
    expect(shares["b"]).toBe(0);
    expect(Number.isNaN(shares["a"] as number)).toBe(false);
  });

  it("can exceed 1 when the total is the income and the budget overspends", () => {
    const shares = categoryShares({ housing: 250_000 }, 200_000);
    expect(shares["housing"]).toBeCloseTo(1.25, 10);
  });

  it("rejects a negative allocation", () => {
    expect(() => categoryShares({ a: -1 }, 100)).toThrow(FinanceInputError);
  });
});

describe("sharePercent", () => {
  it.each([
    [0.25, 1, 25],
    [0.3333333, 1, 33.3],
    [0.3335, 1, 33.4],
    [0.005, 1, 0.5],
    [1, 1, 100],
    [0, 1, 0],
  ])("renders %p as %p%% at %p decimal", (fraction, decimals, expected) => {
    expect(sharePercent(fraction, decimals)).toBe(expected);
  });

  it("supports whole-number percentages", () => {
    expect(sharePercent(0.336, 0)).toBe(34);
  });

  it("does not pretend a non-finite share is meaningful", () => {
    expect(sharePercent(Number.NaN)).toBe(0);
  });

  it("independently rounded shares need not sum to exactly 100", () => {
    // Documented behaviour: this is why FinLearnersLab always shows amounts too.
    const each = sharePercent(1 / 3, 1);
    expect(each * 3).not.toBe(100);
  });
});

describe("formatCents", () => {
  it("formats whole and fractional amounts", () => {
    expect(formatCents(150_000)).toBe("$1,500.00");
    expect(formatCents(99)).toBe("$0.99");
    expect(formatCents(0)).toBe("$0.00");
  });

  it("formats a shortfall", () => {
    expect(formatCents(-15_000)).toBe("-$150.00");
  });
});
