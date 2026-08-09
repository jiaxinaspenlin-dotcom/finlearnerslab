import { z } from "zod";

import {
  compoundGrowth,
  compoundGrowthRange,
  formatCents,
  type Cents,
} from "@/lib/finance";
import {
  defineScenario,
  type LabDefinition,
  type Observation,
  type ScenarioResult,
  type ScenarioVisual,
} from "../types";

/**
 * Lab 04 — Make Your Money Work.
 *
 * Design constraints, applied to every string in this file:
 *
 *  * No security, fund, asset class product, or crypto asset is ever named.
 *  * No return is ever implied to be guaranteed, expected, or likely.
 *  * Every rate is labelled a HYPOTHETICAL ASSUMPTION at the point it produces a
 *    number, not only in a footnote.
 *  * Nothing tells a learner what to do with their money.
 *
 * The teaching is about the SHAPE of compounding, time, and risk — not about what
 * to buy.
 */

interface HorizonScenarioData {
  readonly situation: string;
  readonly initialCents: Cents;
  readonly allowedHorizonYears: readonly number[];
  readonly contributionBounds: { readonly minCents: Cents; readonly maxCents: Cents };
  readonly hypotheticalRates: {
    readonly savingsPercent: number;
    readonly investedPercent: number;
  };
}

const HORIZON_DATA: HorizonScenarioData = {
  situation:
    "You can set aside some money each month. Two goals are on your mind: a " +
    "trip in three years, and something much further off.",
  initialCents: 50_000,
  allowedHorizonYears: [3, 10, 30],
  contributionBounds: { minCents: 0, maxCents: 500_000 },
  hypotheticalRates: { savingsPercent: 2, investedPercent: 6 },
};

const horizonResponseSchema = z
  .object({
    monthlyContributionCents: z
      .number()
      .int({ error: "must be a whole number of cents" })
      .min(HORIZON_DATA.contributionBounds.minCents, { error: "cannot be negative" })
      .max(HORIZON_DATA.contributionBounds.maxCents, {
        error: "is larger than this scenario allows",
      }),
    horizonYears: z
      .number()
      .int()
      .refine((value) => HORIZON_DATA.allowedHorizonYears.includes(value), {
        error: "is not one of the time horizons in this scenario",
      }),
  })
  .strict();

type HorizonResponse = z.infer<typeof horizonResponseSchema>;

function evaluateHorizon(
  response: HorizonResponse,
  data: HorizonScenarioData,
): ScenarioResult {
  const shared = {
    initialCents: data.initialCents,
    monthlyContributionCents: response.monthlyContributionCents,
    years: response.horizonYears,
  };

  const saved = compoundGrowth({
    ...shared,
    annualRatePercent: data.hypotheticalRates.savingsPercent,
  });
  const invested = compoundGrowth({
    ...shared,
    annualRatePercent: data.hypotheticalRates.investedPercent,
  });

  // The same contribution over the longest horizon, for contrast.
  const longest = Math.max(...data.allowedHorizonYears);
  const investedLongest = compoundGrowth({
    ...shared,
    years: longest,
    annualRatePercent: data.hypotheticalRates.investedPercent,
  });

  const difference = invested.finalBalanceCents - saved.finalBalanceCents;

  const observations: Observation[] = [
    {
      id: "contributed-versus-growth",
      tone: "neutral",
      title: `You would put in ${formatCents(invested.totalContributedCents)} over ${response.horizonYears} years`,
      body:
        `Under a hypothetical ${data.hypotheticalRates.investedPercent}% annual ` +
        `return, that would grow to ${formatCents(invested.finalBalanceCents)} — ` +
        `${formatCents(invested.totalGrowthCents)} of which is growth rather than ` +
        `money you contributed. This rate is an assumption chosen to illustrate ` +
        `the arithmetic, not a forecast.`,
    },
    {
      id: "saving-versus-investing",
      tone: "neutral",
      title: "Saving and investing answer different questions",
      body:
        `At a hypothetical ${data.hypotheticalRates.savingsPercent}% — the kind of ` +
        `return associated with keeping money accessible and stable — the same ` +
        `contributions would reach ${formatCents(saved.finalBalanceCents)}, a ` +
        `difference of ${formatCents(difference)}. Saving prioritises the money ` +
        `being there and being worth what you expect. Investing accepts that the ` +
        `value can fall, in exchange for the possibility of more growth. Neither ` +
        `is the better one; they suit different time horizons.`,
    },
  ];

  if (response.horizonYears <= 3) {
    observations.push({
      id: "short-horizon",
      tone: "caution",
      title: "A three-year goal has little room to recover",
      body:
        "Over a short horizon there is not much time for a fall in value to be " +
        "made back before the money is needed. That is why the time horizon, " +
        "rather than the size of the contribution, usually drives how much risk " +
        "a goal can tolerate.",
    });
  } else {
    observations.push({
      id: "long-horizon",
      tone: "neutral",
      title: "A longer horizon changes what a fall in value means",
      body:
        "With decades before the money is needed, a decline has time to be " +
        "recovered — though nothing guarantees that it will be. Length of time " +
        "does not remove risk; it changes how much a temporary fall matters.",
    });
  }

  if (response.horizonYears < longest) {
    observations.push({
      id: "time-effect",
      tone: "neutral",
      title: `The same contribution over ${longest} years reaches ${formatCents(investedLongest.finalBalanceCents)}`,
      body:
        `Contributing the same ` +
        `${formatCents(response.monthlyContributionCents)} a month for ${longest} ` +
        `years instead of ${response.horizonYears} would put in ` +
        `${formatCents(investedLongest.totalContributedCents)} and produce ` +
        `${formatCents(investedLongest.totalGrowthCents)} of growth under the same ` +
        `hypothetical rate. Growth compounds on previous growth, so time affects ` +
        `the result far more than it affects what you contribute.`,
    });
  }

  const horizonVisuals: ScenarioVisual[] = [
    {
      kind: "series",
      xLabel: "Years",
      yLabel: "Balance",
      altText:
        `Balance year by year over ${response.horizonYears} years. At a ` +
        `hypothetical ${data.hypotheticalRates.investedPercent}% it reaches ` +
        `${formatCents(invested.finalBalanceCents)}; at a hypothetical ` +
        `${data.hypotheticalRates.savingsPercent}% it reaches ` +
        `${formatCents(saved.finalBalanceCents)}. Both are assumptions, not forecasts.`,
      series: [
        {
          label: `Hypothetical ${data.hypotheticalRates.investedPercent}%`,
          tone: "positive",
          points: invested.yearly.map((year) => ({
            x: year.year,
            y: year.balanceCents,
          })),
        },
        {
          label: `Hypothetical ${data.hypotheticalRates.savingsPercent}%`,
          tone: "neutral",
          points: saved.yearly.map((year) => ({
            x: year.year,
            y: year.balanceCents,
          })),
        },
      ],
    },
    {
      kind: "comparison",
      altText:
        `Of ${formatCents(invested.finalBalanceCents)}, ` +
        `${formatCents(invested.totalContributedCents)} is money contributed and ` +
        `${formatCents(invested.totalGrowthCents)} is hypothetical growth.`,
      bars: [
        {
          label: "You contributed",
          valueCents: invested.totalContributedCents,
          caption: "Money you put in",
          tone: "neutral",
        },
        {
          label: "Hypothetical growth",
          valueCents: invested.totalGrowthCents,
          caption: "Not a forecast — an assumption's arithmetic",
          tone: "positive",
        },
      ],
    },
  ];

  return {
    headline: `${formatCents(invested.finalBalanceCents)} after ${response.horizonYears} years (hypothetical)`,
    summary:
      `Contributing ${formatCents(response.monthlyContributionCents)} a month for ` +
      `${response.horizonYears} years, starting from ` +
      `${formatCents(data.initialCents)}, you would contribute ` +
      `${formatCents(invested.totalContributedCents)} in total. Under a ` +
      `hypothetical ${data.hypotheticalRates.investedPercent}% annual return that ` +
      `becomes ${formatCents(invested.finalBalanceCents)}; under a hypothetical ` +
      `${data.hypotheticalRates.savingsPercent}% it becomes ` +
      `${formatCents(saved.finalBalanceCents)}.`,
    figures: [
      {
        label: "Total you contribute",
        value: formatCents(invested.totalContributedCents),
        raw: invested.totalContributedCents,
      },
      {
        label: `At a hypothetical ${data.hypotheticalRates.investedPercent}%`,
        value: formatCents(invested.finalBalanceCents),
        raw: invested.finalBalanceCents,
      },
      {
        label: `At a hypothetical ${data.hypotheticalRates.savingsPercent}%`,
        value: formatCents(saved.finalBalanceCents),
        raw: saved.finalBalanceCents,
      },
      {
        label: "Growth beyond contributions (higher rate)",
        value: formatCents(invested.totalGrowthCents),
        raw: invested.totalGrowthCents,
      },
    ],
    observations,
    visuals: horizonVisuals,
    assumptions: [
      `Both rates are HYPOTHETICAL assumptions chosen to illustrate arithmetic. They are not forecasts, expectations, or promises.`,
      "Real returns vary year to year, can be negative, and are not knowable in advance.",
      "Growth compounds monthly; contributions are made at the end of each month.",
      "No tax, fees, or inflation adjustment are included.",
    ],
  };
}

interface RiskProfile {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly hypotheticalRatePercent: number;
  /** A hypothetical band, used to show a range rather than a single figure. */
  readonly hypotheticalRangePercent: readonly [number, number];
  readonly spread: string;
}

interface RiskScenarioData {
  readonly situation: string;
  readonly initialCents: Cents;
  readonly monthlyContributionCents: Cents;
  readonly allowedGoalYears: readonly number[];
  readonly profiles: readonly RiskProfile[];
}

const RISK_DATA: RiskScenarioData = {
  situation:
    "You are setting money aside every month for a goal. How that money is held " +
    "changes the range of places it could end up.",
  initialCents: 100_000,
  monthlyContributionCents: 25_000,
  allowedGoalYears: [5, 20],
  profiles: [
    {
      key: "stable",
      label: "Held as accessible cash savings",
      description:
        "Value stays predictable and the money is available quickly. Growth is " +
        "small, and over long periods rising prices can outpace it.",
      hypotheticalRatePercent: 2,
      hypotheticalRangePercent: [1.5, 2.5],
      spread: "very narrow",
    },
    {
      key: "mixed",
      label: "Spread widely across many different holdings",
      description:
        "Value moves up and down, but spreading money across many unrelated " +
        "holdings means no single one determines the outcome. This is what " +
        "diversification does: it reduces the impact of any one thing going wrong.",
      hypotheticalRatePercent: 5,
      hypotheticalRangePercent: [1, 9],
      spread: "moderate",
    },
    {
      key: "concentrated",
      label: "Concentrated in a single holding",
      description:
        "The outcome depends almost entirely on one thing. That widens the range " +
        "in both directions — a concentrated position can do markedly better or " +
        "markedly worse than a spread one.",
      hypotheticalRatePercent: 5,
      hypotheticalRangePercent: [-4, 14],
      spread: "very wide",
    },
  ],
};

const riskResponseSchema = z
  .object({
    profileKey: z.enum(
      RISK_DATA.profiles.map((profile) => profile.key) as [string, ...string[]],
    ),
    goalYears: z
      .number()
      .int()
      .refine((value) => RISK_DATA.allowedGoalYears.includes(value), {
        error: "is not one of the goal lengths in this scenario",
      }),
  })
  .strict();

type RiskResponse = z.infer<typeof riskResponseSchema>;

function evaluateRisk(
  response: RiskResponse,
  data: RiskScenarioData,
): ScenarioResult {
  const profile =
    data.profiles.find((candidate) => candidate.key === response.profileKey) ??
    data.profiles[0]!;

  const band = compoundGrowthRange(
    {
      initialCents: data.initialCents,
      monthlyContributionCents: data.monthlyContributionCents,
      years: response.goalYears,
    },
    [profile.hypotheticalRangePercent[0], profile.hypotheticalRangePercent[1]],
  );

  const low = band[0]!.result;
  const high = band[1]!.result;
  const contributed = low.totalContributedCents;

  const spreadCents = high.finalBalanceCents - low.finalBalanceCents;

  const observations: Observation[] = [
    {
      id: "range-not-number",
      tone: "neutral",
      title: `A range of ${formatCents(low.finalBalanceCents)} to ${formatCents(high.finalBalanceCents)}`,
      body:
        `Under hypothetical annual rates between ` +
        `${profile.hypotheticalRangePercent[0]}% and ` +
        `${profile.hypotheticalRangePercent[1]}%, ${formatCents(contributed)} of ` +
        `contributions lands somewhere in that ${formatCents(spreadCents)} span. ` +
        `A single projected figure would hide this; the width of the range is the ` +
        `risk, expressed in money.`,
    },
    {
      id: "profile",
      tone: "neutral",
      title: profile.label,
      body: profile.description,
    },
    {
      id: "diversification",
      tone: "neutral",
      title: "What diversification changes",
      body:
        "Spreading money across many unrelated holdings does not remove the " +
        "possibility of loss. What it changes is dependence: with one holding, a " +
        "single bad outcome decides everything; with many, no single outcome does. " +
        "That is why the concentrated range in this scenario is wider at both ends.",
    },
  ];

  if (response.goalYears <= 5 && profile.hypotheticalRangePercent[0] < 0) {
    observations.push({
      id: "short-horizon-wide-range",
      tone: "caution",
      title: "A wide range over a short horizon",
      body:
        "The lower end of this hypothetical band is below zero growth, and five " +
        "years is not long to recover from a fall before the money is needed. " +
        "Time horizon and tolerance for a wide range are the same question asked " +
        "two ways.",
    });
  }

  const riskVisuals: ScenarioVisual[] = [
    {
      kind: "series",
      xLabel: "Years",
      yLabel: "Balance",
      altText:
        `Two hypothetical paths over ${response.goalYears} years, at ` +
        `${profile.hypotheticalRangePercent[0]}% and ` +
        `${profile.hypotheticalRangePercent[1]}%. They end at ` +
        `${formatCents(low.finalBalanceCents)} and ` +
        `${formatCents(high.finalBalanceCents)}. The gap between them is the risk, ` +
        `expressed in money — neither line is a prediction.`,
      series: [
        {
          label: `Lower end (${profile.hypotheticalRangePercent[0]}%)`,
          tone: "caution",
          points: low.yearly.map((year) => ({ x: year.year, y: year.balanceCents })),
        },
        {
          label: `Upper end (${profile.hypotheticalRangePercent[1]}%)`,
          tone: "positive",
          points: high.yearly.map((year) => ({ x: year.year, y: year.balanceCents })),
        },
      ],
    },
    {
      kind: "comparison",
      altText:
        `Contributions of ${formatCents(contributed)} land somewhere between ` +
        `${formatCents(low.finalBalanceCents)} and ` +
        `${formatCents(high.finalBalanceCents)} — a ${profile.spread} spread of ` +
        `${formatCents(spreadCents)}.`,
      bars: [
        {
          label: "You contribute",
          valueCents: contributed,
          caption: "Known",
          tone: "neutral",
        },
        {
          label: "Lower end",
          valueCents: low.finalBalanceCents,
          caption: `Hypothetical ${profile.hypotheticalRangePercent[0]}%`,
          tone: "caution",
        },
        {
          label: "Upper end",
          valueCents: high.finalBalanceCents,
          caption: `Hypothetical ${profile.hypotheticalRangePercent[1]}%`,
          tone: "positive",
        },
      ],
    },
  ];

  return {
    headline: `${formatCents(low.finalBalanceCents)} – ${formatCents(high.finalBalanceCents)} (hypothetical range)`,
    summary:
      `Over ${response.goalYears} years you would contribute ` +
      `${formatCents(contributed)}. Under hypothetical annual rates of ` +
      `${profile.hypotheticalRangePercent[0]}% to ` +
      `${profile.hypotheticalRangePercent[1]}%, the result ranges from ` +
      `${formatCents(low.finalBalanceCents)} to ` +
      `${formatCents(high.finalBalanceCents)} — a ${profile.spread} spread.`,
    figures: [
      {
        label: "Total you contribute",
        value: formatCents(contributed),
        raw: contributed,
      },
      {
        label: `Lower end (hypothetical ${profile.hypotheticalRangePercent[0]}%)`,
        value: formatCents(low.finalBalanceCents),
        raw: low.finalBalanceCents,
      },
      {
        label: `Upper end (hypothetical ${profile.hypotheticalRangePercent[1]}%)`,
        value: formatCents(high.finalBalanceCents),
        raw: high.finalBalanceCents,
      },
      {
        label: "Width of the range",
        value: formatCents(spreadCents),
        raw: spreadCents,
      },
    ],
    observations,
    visuals: riskVisuals,
    assumptions: [
      "Every rate here is a HYPOTHETICAL assumption used to illustrate how a range behaves. None is a forecast or an expectation.",
      "Real returns are not a fixed band. They vary, can be negative for long stretches, and are not knowable in advance.",
      "The ranges are illustrative shapes, not measured outcomes of any actual holding.",
      "Growth compounds monthly; contributions are made at the end of each month. No tax, fees, or inflation.",
    ],
  };
}

export const makeYourMoneyWork: LabDefinition = {
  slug: "make-your-money-work",
  order: 4,
  title: "Lab 04 — Make Your Money Work",
  shortDescription:
    "Explore how time, compounding, and the spread of outcomes interact — using clearly hypothetical assumptions.",
  objectives: [
    "Understand how compound growth accumulates over time",
    "Understand why time horizon shapes the decision",
    "Understand what diversification does and does not do",
    "Understand the tradeoff between risk and potential return",
    "Distinguish saving from investing, and when each fits",
  ],
  concept: {
    summary:
      "Money set aside can grow, and growth earned earlier itself earns later — " +
      "which is why time matters more than most people expect. Everything in this " +
      "lab uses hypothetical rates, because real returns are not knowable in advance.",
    points: [
      {
        title: "Compounding, plainly",
        body:
          "Growth is calculated on the balance, including growth already earned. " +
          "Early contributions therefore do more work than later ones, not because " +
          "they are larger but because they have longer to compound.",
      },
      {
        title: "Time horizon shapes the decision",
        body:
          "Money needed in three years and money needed in thirty are different " +
          "problems. A short horizon leaves little room to recover from a fall in " +
          "value; a long one leaves more, though nothing guarantees recovery.",
      },
      {
        title: "Risk means a range, not a number",
        body:
          "Higher potential return comes with a wider range of possible outcomes, " +
          "including worse ones. Any projection showing a single number is hiding " +
          "the range that actually matters.",
      },
      {
        title: "Diversification reduces dependence",
        body:
          "Spreading money across many unrelated holdings does not remove the " +
          "chance of loss. It removes the situation where one outcome decides " +
          "everything.",
      },
      {
        title: "Saving and investing are different jobs",
        body:
          "Saving keeps money available and predictable — the right tool for an " +
          "emergency fund or a near-term goal. Investing accepts variation in " +
          "value in exchange for the possibility of growth over longer periods.",
      },
    ],
  },
  scenarios: [
    defineScenario<HorizonScenarioData, HorizonResponse>({
      slug: "time-horizon",
      title: "How long is the money working?",
      prompt:
        "Choose a monthly contribution and a time horizon, then compare what the " +
        "same money does over different lengths of time.",
      order: 1,
      required: true,
      kind: "growth_projection",
      data: HORIZON_DATA,
      responseSchema: horizonResponseSchema,
      evaluate: evaluateHorizon,
    }),
    defineScenario<RiskScenarioData, RiskResponse>({
      slug: "risk-and-diversification",
      title: "How wide is the range?",
      prompt:
        "Choose how the money is held and how long the goal runs. The result is " +
        "shown as a range, because that is what risk actually looks like.",
      order: 2,
      required: true,
      kind: "growth_projection",
      data: RISK_DATA,
      responseSchema: riskResponseSchema,
      evaluate: evaluateRisk,
    }),
  ],
  reflectionPrompt:
    "How did the time horizon change the decision in this simulation?",
  requiresReflection: true,
  published: true,
};
