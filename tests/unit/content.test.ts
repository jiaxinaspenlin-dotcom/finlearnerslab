import { describe, expect, it } from "vitest";

import {
  LABS,
  PUBLISHED_LABS,
  getLab,
  getPublishedLab,
  getScenario,
  requiredScenarioSlugs,
} from "@/content/labs";
import {
  LUDWITT_EVENT_NAMES,
  PROHIBITED_CONTENT_PATTERNS,
  collectLabText,
  labContentSchema,
} from "@/content/schema";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";

/**
 * Authored-content guarantees.
 *
 * Content is hand-written prose and data, so it is the part of the system most
 * likely to drift away from its constraints during editing. These tests are the
 * automated half of keeping FinLearnersLab educational rather than advisory.
 */

describe("the lab registry", () => {
  it("contains exactly the four required labs", () => {
    expect(LABS).toHaveLength(4);
    expect(LABS.map((lab) => lab.slug)).toEqual([
      "build-a-budget",
      "build-your-safety-net",
      "cost-of-debt",
      "make-your-money-work",
    ]);
  });

  it("publishes all four", () => {
    expect(PUBLISHED_LABS).toHaveLength(4);
  });

  it("has unique lab slugs", () => {
    const slugs = LABS.map((lab) => lab.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("is in deterministic teaching order", () => {
    expect(LABS.map((lab) => lab.order)).toEqual([1, 2, 3, 4]);

    for (let i = 1; i < LABS.length; i += 1) {
      expect(LABS[i]!.order).toBeGreaterThan(LABS[i - 1]!.order);
    }
  });

  it("resolves labs by slug and rejects unknown ones", () => {
    expect(getLab("cost-of-debt")?.order).toBe(3);
    expect(getLab("no-such-lab")).toBeUndefined();
    expect(getPublishedLab("build-a-budget")?.slug).toBe("build-a-budget");
  });

  it("resolves scenarios only within their own lab", () => {
    expect(getScenario("cost-of-debt", "repayment-plan")).toBeDefined();
    // A real scenario slug, but not in this lab.
    expect(getScenario("build-a-budget", "repayment-plan")).toBeUndefined();
    expect(getScenario("no-such-lab", "repayment-plan")).toBeUndefined();
  });
});

describe.each(LABS.map((lab) => [lab.slug, lab] as const))(
  "lab %s",
  (_slug, lab) => {
    it("validates against the authored-content schema", () => {
      const parsed = labContentSchema.safeParse(lab);
      expect(parsed.success).toBe(true);
    });

    it("states at least three learning objectives", () => {
      expect(lab.objectives.length).toBeGreaterThanOrEqual(3);
      for (const objective of lab.objectives) {
        expect(objective.trim().length).toBeGreaterThan(10);
      }
    });

    it("explains the concept before asking for a decision", () => {
      expect(lab.concept.summary.length).toBeGreaterThan(40);
      expect(lab.concept.points.length).toBeGreaterThanOrEqual(2);
    });

    it("has at least one required interactive scenario", () => {
      const required = requiredScenarioSlugs(lab);
      expect(required.length).toBeGreaterThanOrEqual(1);
    });

    it("has a reflection prompt", () => {
      expect(lab.reflectionPrompt.trim().length).toBeGreaterThan(15);
      expect(lab.reflectionPrompt).toMatch(/\?$/);
    });

    it("has uniquely slugged scenarios in a deterministic order", () => {
      const slugs = lab.scenarios.map((scenario) => scenario.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const orders = lab.scenarios.map((scenario) => scenario.order);
      expect([...orders].sort((a, b) => a - b)).toEqual(orders);
    });

    it("gives every scenario a prompt that asks for a decision", () => {
      for (const scenario of lab.scenarios) {
        expect(scenario.prompt.length).toBeGreaterThan(20);
      }
    });
  },
);

describe("content never becomes financial advice", () => {
  const ALL_TEXT = LABS.flatMap((lab) =>
    collectLabText(lab).map((text) => [lab.slug, text] as const),
  );

  it.each(PROHIBITED_CONTENT_PATTERNS)(
    "contains no $label",
    ({ pattern }) => {
      const offenders = ALL_TEXT.filter(([, text]) => pattern.test(text)).map(
        ([slug, text]) => `${slug}: ${text.slice(0, 120)}`,
      );

      expect(offenders).toEqual([]);
    },
  );

  it("never names an individual security, fund, or crypto asset", () => {
    const named = /\b(?:apple|tesla|nvidia|vanguard|fidelity|blackrock|bitcoin|ethereum)\b/i;
    const offenders = ALL_TEXT.filter(([, text]) => named.test(text));

    expect(offenders).toEqual([]);
  });

  it("labels every assumed rate in the investing lab as hypothetical", () => {
    const lab = getLab("make-your-money-work")!;

    // Every scenario's assumptions must say so explicitly, in the learner's view.
    for (const scenario of lab.scenarios) {
      const evaluation = scenario.evaluateRaw(
        scenario.slug === "time-horizon"
          ? { monthlyContributionCents: 20_000, horizonYears: 10 }
          : { profileKey: "mixed", goalYears: 20 },
      );

      expect(evaluation.ok).toBe(true);
      if (!evaluation.ok) return;

      const assumptions = evaluation.result.assumptions.join(" ");
      expect(assumptions.toLowerCase()).toContain("hypothetical");
      expect(assumptions.toLowerCase()).toMatch(/not (?:a )?forecast|not knowable/);
    }
  });

  it("never implies a guaranteed outcome in a rendered result", () => {
    const lab = getLab("make-your-money-work")!;
    const evaluation = lab.scenarios[0]!.evaluateRaw({
      monthlyContributionCents: 50_000,
      horizonYears: 30,
    });

    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    const rendered = JSON.stringify(evaluation.result).toLowerCase();
    expect(rendered).not.toContain("guaranteed");
    expect(rendered).not.toContain("risk-free");
    expect(rendered).not.toMatch(/you will earn/);
  });
});

describe("content never references platform internals", () => {
  it("embeds no Ludwitt event name in learner-facing text", () => {
    const allText = LABS.flatMap(collectLabText).join("\n").toLowerCase();

    for (const eventName of LUDWITT_EVENT_NAMES) {
      expect(allText).not.toContain(eventName);
    }
  });

  it("embeds no credential-shaped material", () => {
    const allText = LABS.flatMap(collectLabText).join("\n");

    expect(allText).not.toMatch(/eyJ[A-Za-z0-9_-]+\./);
    expect(allText.toLowerCase()).not.toContain("api_key");
    expect(allText.toLowerCase()).not.toContain("jwt_secret");
    expect(allText).not.toContain("ludwitt.hult");
  });
});

describe("the educational disclaimer", () => {
  it("is the exact required wording", () => {
    expect(EDUCATIONAL_DISCLAIMER).toBe(
      "FinLearnersLab provides educational simulations and general financial-literacy " +
        "information. It does not provide individualized financial, investment, " +
        "tax, or legal advice.",
    );
  });
});

describe("scenario evaluation is deterministic and validated", () => {
  it("returns the same result for the same submission, every time", () => {
    const scenario = getScenario("cost-of-debt", "repayment-plan")!.scenario;

    const first = scenario.evaluateRaw({ monthlyPaymentCents: 15_000 });
    const second = scenario.evaluateRaw({ monthlyPaymentCents: 15_000 });

    expect(first).toEqual(second);
  });

  it("rejects a submission that does not match the authored schema", () => {
    const scenario = getScenario("cost-of-debt", "repayment-plan")!.scenario;

    const evaluation = scenario.evaluateRaw({ monthlyPaymentCents: -1 });

    expect(evaluation.ok).toBe(false);
    if (evaluation.ok) return;
    expect(evaluation.issues.length).toBeGreaterThan(0);
  });

  it("rejects an unknown field rather than ignoring it", () => {
    const scenario = getScenario("cost-of-debt", "repayment-plan")!.scenario;

    const evaluation = scenario.evaluateRaw({
      monthlyPaymentCents: 15_000,
      completed: true,
      userId: "attacker",
    });

    expect(evaluation.ok).toBe(false);
  });

  it("does not echo submitted values in a validation error", () => {
    const scenario = getScenario("cost-of-debt", "repayment-plan")!.scenario;

    const evaluation = scenario.evaluateRaw({ monthlyPaymentCents: 999_999_999 });

    expect(evaluation.ok).toBe(false);
    if (evaluation.ok) return;
    // Field names and reasons only — the amounts are the learner's private answers.
    expect(evaluation.issues.join(" ")).not.toContain("999999999");
  });

  it("produces a screen-reader-usable summary for every lab", () => {
    const submissions: Record<string, unknown> = {
      "monthly-allocation": {
        allocations: {
          housing: 115_000,
          utilities: 16_500,
          groceries: 40_000,
          transportation: 20_000,
          insurance: 14_000,
          entertainment: 8_000,
          emergency_savings: 15_000,
          debt_repayment: 10_000,
          discretionary: 5_000,
        },
      },
      "car-repair": {
        allocations: {
          emergency_savings: 60_000,
          checking: 20_000,
          reduce_optional_spending: 10_000,
          credit_card: 0,
        },
      },
      "income-reduction": {
        allocations: {
          emergency_savings: 80_000,
          checking: 0,
          reduce_optional_spending: 40_000,
          credit_card: 0,
        },
      },
      "repayment-plan": { monthlyPaymentCents: 20_000 },
      "time-horizon": { monthlyContributionCents: 25_000, horizonYears: 10 },
      "risk-and-diversification": { profileKey: "mixed", goalYears: 20 },
    };

    for (const lab of LABS) {
      for (const scenario of lab.scenarios) {
        const evaluation = scenario.evaluateRaw(submissions[scenario.slug]);

        expect(
          evaluation.ok,
          `${lab.slug}/${scenario.slug} should evaluate`,
        ).toBe(true);
        if (!evaluation.ok) continue;

        const { result } = evaluation;
        expect(result.headline.length).toBeGreaterThan(5);
        // A sentence that stands on its own, for a screen reader.
        expect(result.summary.length).toBeGreaterThan(40);
        expect(result.figures.length).toBeGreaterThan(0);
        expect(result.observations.length).toBeGreaterThan(0);
        // Numbers are never shown without the assumptions behind them.
        expect(result.assumptions.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("Lab 01 feedback is scenario-specific, not a graded percentage", () => {
  const scenario = getScenario("build-a-budget", "monthly-allocation")!.scenario;

  const allocate = (overrides: Record<string, number> = {}) =>
    scenario.evaluateRaw({
      allocations: {
        housing: 115_000,
        utilities: 16_500,
        groceries: 40_000,
        transportation: 20_000,
        insurance: 14_000,
        entertainment: 8_000,
        emergency_savings: 15_000,
        debt_repayment: 10_000,
        discretionary: 5_000,
        ...overrides,
      },
    });

  it("never grades against a universal budgeting rule", () => {
    const evaluation = allocate();
    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    const rendered = JSON.stringify(evaluation.result).toLowerCase();

    expect(rendered).not.toContain("50/30/20");
    expect(rendered).not.toMatch(/\bshould (?:be|spend|allocate) (?:no more than|at least|around) \d/);
    expect(rendered).not.toMatch(/\bideal(?:ly)? (?:budget|allocation|split)\b/);
    expect(rendered).not.toMatch(/\byour score\b/);
  });

  it("reports overspending as a consequence, not a failure grade", () => {
    const evaluation = allocate({ housing: 250_000 });
    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    const overspent = evaluation.result.observations.find(
      (observation) => observation.id === "overspent",
    );

    expect(overspent).toBeDefined();
    expect(overspent!.tone).toBe("critical");
    expect(evaluation.result.headline).toContain("Overspent");
  });

  it("notes the absence of savings without moralising", () => {
    const evaluation = allocate({ emergency_savings: 0 });
    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    const observation = evaluation.result.observations.find(
      (candidate) => candidate.id === "no-savings",
    );

    expect(observation).toBeDefined();
    expect(observation!.body.toLowerCase()).toContain("workable plan");
  });

  it("reports fixed-cost share as a fact about flexibility", () => {
    const evaluation = allocate();
    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    const observation = evaluation.result.observations.find(
      (candidate) => candidate.id === "fixed-share",
    );

    expect(observation).toBeDefined();
    expect(observation!.tone).toBe("neutral");
  });
});

describe("Lab 02 explains borrowing without shaming it", () => {
  const scenario = getScenario("build-your-safety-net", "car-repair")!.scenario;

  it("quantifies the cost of credit rather than discouraging it", () => {
    const evaluation = scenario.evaluateRaw({
      allocations: {
        emergency_savings: 0,
        checking: 0,
        reduce_optional_spending: 0,
        credit_card: 90_000,
      },
    });

    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    const borrowing = evaluation.result.observations.find(
      (candidate) => candidate.id === "borrowing-cost",
    );

    expect(borrowing).toBeDefined();
    // Neutral tone: a price, not a telling-off.
    expect(borrowing!.tone).toBe("neutral");

    const rendered = JSON.stringify(evaluation.result).toLowerCase();
    for (const shaming of ["should not", "bad idea", "mistake", "irresponsible", "avoid using credit"]) {
      expect(rendered).not.toContain(shaming);
    }
  });

  it("refuses to draw more from a source than it holds", () => {
    const evaluation = scenario.evaluateRaw({
      allocations: {
        emergency_savings: 90_000, // only $600 available
        checking: 0,
        reduce_optional_spending: 0,
        credit_card: 0,
      },
    });

    expect(evaluation.ok).toBe(false);
  });

  it("reports a shortfall when the cost is not fully covered", () => {
    const evaluation = scenario.evaluateRaw({
      allocations: {
        emergency_savings: 10_000,
        checking: 0,
        reduce_optional_spending: 0,
        credit_card: 0,
      },
    });

    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    expect(
      evaluation.result.observations.some((o) => o.id === "shortfall"),
    ).toBe(true);
  });
});

describe("Lab 03 surfaces the non-amortising case", () => {
  const scenario = getScenario("cost-of-debt", "repayment-plan")!.scenario;

  it("says the balance never clears rather than showing a huge month count", () => {
    // $4,200 at 21.9% accrues ~$76.65/month; $50 never touches principal.
    const evaluation = scenario.evaluateRaw({ monthlyPaymentCents: 5_000 });

    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    expect(evaluation.result.headline).toBe("This payment never clears the balance");

    const observation = evaluation.result.observations.find(
      (candidate) => candidate.id === "does-not-amortize",
    );
    expect(observation?.tone).toBe("critical");

    // No payoff-month figure is offered, because there is no payoff.
    expect(
      evaluation.result.figures.some((figure) => figure.label === "Months to pay off"),
    ).toBe(false);
  });

  it("shows a payoff and total interest for a workable payment", () => {
    const evaluation = scenario.evaluateRaw({ monthlyPaymentCents: 20_000 });

    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    const months = evaluation.result.figures.find(
      (figure) => figure.label === "Months to pay off",
    );
    const interest = evaluation.result.figures.find(
      (figure) => figure.label === "Total interest",
    );

    expect(months?.raw).toBeGreaterThan(0);
    expect(interest?.raw).toBeGreaterThan(0);
  });

  it("states the APR ÷ 12 assumption to the learner", () => {
    const evaluation = scenario.evaluateRaw({ monthlyPaymentCents: 20_000 });

    expect(evaluation.ok).toBe(true);
    if (!evaluation.ok) return;

    expect(evaluation.result.assumptions.join(" ")).toContain("APR ÷ 12");
  });
});
