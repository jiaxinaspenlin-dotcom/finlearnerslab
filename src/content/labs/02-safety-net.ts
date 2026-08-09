import { z } from "zod";

import {
  formatCents,
  simulatePayoff,
  type Cents,
} from "@/lib/finance";
import {
  defineScenario,
  type LabDefinition,
  type Figure,
  type Observation,
  type Scenario,
  type ScenarioResult,
} from "../types";

/**
 * Lab 02 — Build Your Safety Net.
 *
 * Design constraint: learners are never shamed for choosing credit. Credit is a
 * real tool with a real, quantifiable price. FinLearnersLab states the price and the
 * tradeoff and leaves the judgement to the person who has to live with it —
 * someone with no savings and a car they need for work is not making a mistake by
 * borrowing, they are making the only move available.
 */

interface FundingSource {
  readonly key: string;
  readonly label: string;
  readonly availableCents: Cents;
  readonly liquidity: "immediate" | "same_week" | "borrowed";
  readonly note: string;
  /** Present only on borrowing sources. */
  readonly borrowing?: {
    readonly aprPercent: number;
    readonly assumedMonthlyPaymentCents: Cents;
  };
}

interface SafetyNetScenarioData {
  readonly situation: string;
  readonly expenseLabel: string;
  readonly expenseCents: Cents;
  readonly plannedOrEmergency: "emergency" | "planned";
  readonly essentialMonthlyCostsCents: Cents;
  readonly sources: readonly FundingSource[];
}

function buildResponseSchema(sources: readonly FundingSource[]) {
  return z
    .object({
      allocations: z
        .object(
          Object.fromEntries(
            sources.map((source) => [
              source.key,
              z
                .number()
                .int({ error: "must be a whole number of cents" })
                .min(0, { error: "cannot be negative" })
                .max(source.availableCents, {
                  error: `is more than this source has available`,
                }),
            ]),
          ),
        )
        .strict(),
    })
    // Strict on the envelope too, so a forged field alongside the answer is
    // refused rather than quietly stripped. See the note in Lab 01.
    .strict();
}

type SafetyNetResponse = { allocations: Record<string, number> };

function evaluateSafetyNet(
  response: SafetyNetResponse,
  data: SafetyNetScenarioData,
): ScenarioResult {
  const allocations = response.allocations;

  const totalFunded = Object.values(allocations).reduce(
    (sum, value) => sum + value,
    0,
  );
  const shortfall = data.expenseCents - totalFunded;

  const borrowedCents = data.sources
    .filter((source) => source.liquidity === "borrowed")
    .reduce((sum, source) => sum + (allocations[source.key] ?? 0), 0);

  const liquidUsedCents = data.sources
    .filter((source) => source.liquidity !== "borrowed")
    .reduce((sum, source) => sum + (allocations[source.key] ?? 0), 0);

  const liquidRemainingCents = data.sources
    .filter(
      (source) =>
        source.liquidity === "immediate" || source.liquidity === "same_week",
    )
    .reduce(
      (sum, source) => sum + source.availableCents - (allocations[source.key] ?? 0),
      0,
    );

  const bufferMonths =
    data.essentialMonthlyCostsCents === 0
      ? 0
      : liquidRemainingCents / data.essentialMonthlyCostsCents;

  const observations: Observation[] = [];
  const figures: Figure[] = [
    { label: "Cost to cover", value: formatCents(data.expenseCents), raw: data.expenseCents },
    { label: "You covered", value: formatCents(totalFunded), raw: totalFunded },
  ];

  // --- Is the cost actually covered? --------------------------------------
  if (shortfall > 0) {
    observations.push({
      id: "shortfall",
      tone: "critical",
      title: `${formatCents(shortfall)} of this cost is still unfunded`,
      body:
        "The bill does not shrink because the money is not there. An unfunded " +
        "gap usually turns into a late fee, a payment plan, or borrowing at a " +
        "worse rate than you would have chosen deliberately.",
    });
  } else if (shortfall < 0) {
    observations.push({
      id: "over-funded",
      tone: "neutral",
      title: `You set aside ${formatCents(-shortfall)} more than the cost`,
      body:
        "Money moved out of savings that the bill did not need is money that " +
        "stopped being a buffer. It is worth moving back.",
    });
  } else {
    observations.push({
      id: "covered",
      tone: "positive",
      title: "The cost is fully covered",
      body: `You covered all ${formatCents(data.expenseCents)} from the sources you chose.`,
    });
  }

  // --- Liquidity ----------------------------------------------------------
  observations.push({
    id: "liquidity",
    tone: "neutral",
    title: "Liquidity is what made this possible",
    body:
      `You used ${formatCents(liquidUsedCents)} of money you could reach quickly. ` +
      `Liquidity is how fast an asset becomes spendable without losing value — ` +
      `cash in a savings account is liquid, and that is exactly what makes it ` +
      `useful for a cost that arrives without warning. ` +
      `After this, ${formatCents(liquidRemainingCents)} remains within reach.`,
  });

  // --- Borrowing cost, stated plainly and without judgement ---------------
  if (borrowedCents > 0) {
    const creditSource = data.sources.find(
      (source) => source.liquidity === "borrowed" && (allocations[source.key] ?? 0) > 0,
    );
    const borrowing = creditSource?.borrowing;

    if (borrowing) {
      const payoff = simulatePayoff({
        balanceCents: borrowedCents,
        aprPercent: borrowing.aprPercent,
        monthlyPaymentCents: borrowing.assumedMonthlyPaymentCents,
      });

      if (payoff.amortizes) {
        figures.push({
          label: "Interest on the borrowed portion",
          value: formatCents(payoff.totalInterestCents),
          raw: payoff.totalInterestCents,
        });
        figures.push({
          label: "Months to repay it",
          value: `${payoff.months}`,
          raw: payoff.months,
        });

        observations.push({
          id: "borrowing-cost",
          tone: "neutral",
          title: `Borrowing ${formatCents(borrowedCents)} costs ${formatCents(payoff.totalInterestCents)}`,
          body:
            `At ${borrowing.aprPercent}% APR, repaying ` +
            `${formatCents(borrowing.assumedMonthlyPaymentCents)} a month clears ` +
            `this in ${payoff.months} months and adds ` +
            `${formatCents(payoff.totalInterestCents)} in interest. That is the ` +
            `price of solving the problem today instead of having solved it in ` +
            `advance — sometimes it is the right price to pay, and it is worth ` +
            `knowing what it is.`,
        });
      } else {
        observations.push({
          id: "borrowing-does-not-clear",
          tone: "caution",
          title: "At this payment, the borrowed balance would not shrink",
          body:
            `Interest on ${formatCents(borrowedCents)} at ${borrowing.aprPercent}% ` +
            `comes to ${formatCents(payoff.firstMonthInterestCents)} in the first ` +
            `month, which is at least the assumed ` +
            `${formatCents(borrowing.assumedMonthlyPaymentCents)} payment. Lab 03 ` +
            `covers what happens then.`,
        });
      }
    }
  } else if (shortfall <= 0) {
    observations.push({
      id: "no-borrowing",
      tone: "positive",
      title: "You covered this without borrowing",
      body:
        "Nothing was added to a balance that charges interest, so this cost is " +
        "finished rather than carried forward.",
    });
  }

  // --- Resilience after the event -----------------------------------------
  const bufferLabel = bufferMonths >= 1
    ? `about ${Math.floor(bufferMonths * 10) / 10} months`
    : "less than a month";

  figures.push({
    label: "Liquid money left",
    value: formatCents(liquidRemainingCents),
    raw: liquidRemainingCents,
  });
  figures.push({
    label: "Essential costs it would cover",
    value: bufferLabel,
    raw: bufferMonths,
  });

  observations.push({
    id: "resilience",
    tone: bufferMonths >= 1 ? "positive" : "caution",
    title: `After this, you could cover ${bufferLabel} of essentials`,
    body:
      `Your essential costs run ${formatCents(data.essentialMonthlyCostsCents)} a ` +
      `month, and ${formatCents(liquidRemainingCents)} stays within reach. ` +
      `Resilience is not about the cost you just met — it is about what is left ` +
      `for the next one, which is the question a second unexpected expense would ask.`,
  });

  // --- Planned versus unplanned -------------------------------------------
  observations.push({
    id: "planned-or-emergency",
    tone: "neutral",
    title:
      data.plannedOrEmergency === "emergency"
        ? "This was a genuine emergency"
        : "This was a predictable cost arriving at an awkward time",
    body:
      data.plannedOrEmergency === "emergency"
        ? "It was unpredictable in timing and amount, which is precisely what an " +
          "emergency fund exists for. Costs you can see coming — an annual " +
          "premium, a known renewal — are better handled by saving toward them on " +
          "a schedule, so they never compete with the emergency fund."
        : "Costs like this are foreseeable even when the exact timing is not. " +
          "Setting money aside for them on a schedule keeps them from drawing " +
          "down the fund meant for genuine surprises.",
  });

  const summary =
    `You covered ${formatCents(totalFunded)} of a ${formatCents(data.expenseCents)} ` +
    `cost${borrowedCents > 0 ? `, ${formatCents(borrowedCents)} of it borrowed` : " without borrowing"}. ` +
    `${formatCents(liquidRemainingCents)} of liquid money remains, which would cover ` +
    `${bufferLabel} of essential costs.`;

  return {
    headline:
      shortfall > 0
        ? `${formatCents(shortfall)} still unfunded`
        : `Covered — ${formatCents(liquidRemainingCents)} left in reach`,
    summary,
    figures,
    observations,
    visuals: [
      {
        kind: "allocation",
        capLabel: data.expenseLabel,
        capValueCents: data.expenseCents,
        segments: data.sources.map((source) => ({
          label: source.label,
          valueCents: allocations[source.key] ?? 0,
          tone: source.liquidity === "borrowed" ? "caution" : "positive",
        })),
        altText:
          `Covering ${formatCents(data.expenseCents)}: ` +
          data.sources
            .map(
              (source) =>
                `${source.label} ${formatCents(allocations[source.key] ?? 0)}`,
            )
            .join(", ") +
          `. Total covered ${formatCents(totalFunded)}` +
          (shortfall > 0 ? `, ${formatCents(shortfall)} still unfunded.` : "."),
      },
      {
        kind: "comparison",
        altText:
          `Liquid money before this cost ${formatCents(
            liquidRemainingCents + liquidUsedCents,
          )}, after ${formatCents(liquidRemainingCents)}. ` +
          `Essential monthly costs ${formatCents(data.essentialMonthlyCostsCents)}.`,
        bars: [
          {
            label: "Liquid before",
            valueCents: liquidRemainingCents + liquidUsedCents,
            caption: "Reachable quickly, before this cost",
            tone: "neutral",
          },
          {
            label: "Liquid after",
            valueCents: liquidRemainingCents,
            caption: "What is left for the next surprise",
            tone: bufferMonths >= 1 ? "positive" : "caution",
          },
          {
            label: "One month of essentials",
            valueCents: data.essentialMonthlyCostsCents,
            caption: "For scale",
            tone: "neutral",
          },
        ],
      },
    ],
    assumptions: [
      "Interest on any borrowed portion uses a nominal monthly rate of APR ÷ 12, with no fees and no rate changes.",
      "The assumed repayment amount is the scenario's, not a recommendation.",
      "Available balances are the scenario's starting position and do not change during the month.",
    ],
  };
}

const CAR_REPAIR: SafetyNetScenarioData = {
  situation:
    "Your car fails its inspection on a Tuesday. The garage quotes $900 for " +
    "repairs it needs to pass, and you drive to work.",
  expenseLabel: "Car repair",
  expenseCents: 90_000,
  plannedOrEmergency: "emergency",
  essentialMonthlyCostsCents: 210_000,
  sources: [
    {
      key: "emergency_savings",
      label: "Emergency savings",
      availableCents: 60_000,
      liquidity: "immediate",
      note: "$600 set aside for exactly this kind of thing.",
    },
    {
      key: "checking",
      label: "Checking account",
      availableCents: 45_000,
      liquidity: "immediate",
      note: "$450, and rent is due in eleven days.",
    },
    {
      key: "reduce_optional_spending",
      label: "Cut optional spending this month",
      availableCents: 20_000,
      liquidity: "same_week",
      note: "Up to $200 by pausing subscriptions and eating in.",
    },
    {
      key: "credit_card",
      label: "Credit card",
      availableCents: 300_000,
      liquidity: "borrowed",
      note: "$3,000 of available credit at 22.9% APR.",
      borrowing: { aprPercent: 22.9, assumedMonthlyPaymentCents: 15_000 },
    },
  ],
};

const INCOME_REDUCTION: SafetyNetScenarioData = {
  situation:
    "Your hours are cut for two months. Take-home pay drops by $600 a month, " +
    "leaving a $1,200 gap against costs that have not changed.",
  expenseLabel: "Two-month income gap",
  expenseCents: 120_000,
  plannedOrEmergency: "emergency",
  essentialMonthlyCostsCents: 210_000,
  sources: [
    {
      key: "emergency_savings",
      label: "Emergency savings",
      availableCents: 80_000,
      liquidity: "immediate",
      note: "$800 saved.",
    },
    {
      key: "checking",
      label: "Checking account",
      availableCents: 30_000,
      liquidity: "immediate",
      note: "$300 of working balance.",
    },
    {
      key: "reduce_optional_spending",
      label: "Cut optional spending for two months",
      availableCents: 44_000,
      liquidity: "same_week",
      note: "Up to $440 across both months.",
    },
    {
      key: "credit_card",
      label: "Credit card",
      availableCents: 300_000,
      liquidity: "borrowed",
      note: "$3,000 of available credit at 22.9% APR.",
      borrowing: { aprPercent: 22.9, assumedMonthlyPaymentCents: 12_000 },
    },
  ],
};

function safetyNetScenario(
  slug: string,
  title: string,
  prompt: string,
  order: number,
  data: SafetyNetScenarioData,
): Scenario {
  return defineScenario<SafetyNetScenarioData, SafetyNetResponse>({
    slug,
    title,
    prompt,
    order,
    required: true,
    kind: "funding_choice",
    data,
    responseSchema: buildResponseSchema(data.sources) as z.ZodType<SafetyNetResponse>,
    evaluate: evaluateSafetyNet,
  });
}

export const buildYourSafetyNet: LabDefinition = {
  slug: "build-your-safety-net",
  order: 2,
  title: "Lab 02 — Build Your Safety Net",
  shortDescription:
    "Meet two unexpected costs from the money you actually have, and see what each way of paying leaves behind.",
  objectives: [
    "Understand what an emergency fund is for",
    "Understand liquidity and why it matters under time pressure",
    "Distinguish a genuine emergency from a predictable cost",
    "Compare using savings against borrowing, including what borrowing costs",
    "Judge financial resilience by what remains after the event",
  ],
  concept: {
    summary:
      "An emergency fund is not an investment. Its job is to be available at " +
      "short notice, so an unexpected cost becomes an inconvenience rather than a " +
      "debt with interest attached.",
    points: [
      {
        title: "Liquidity is the whole point",
        body:
          "Liquidity is how quickly money becomes spendable without losing value. " +
          "An emergency fund trades growth for availability on purpose — money " +
          "that takes a week to reach, or that might be worth less on the day you " +
          "need it, cannot do this job.",
      },
      {
        title: "Emergencies and predictable costs are different problems",
        body:
          "A car repair you could not foresee is an emergency. An annual insurance " +
          "premium is not — it is a known cost arriving on a known date. Saving " +
          "toward predictable costs separately keeps them from draining the fund " +
          "meant for genuine surprises. Emergency travel and an unexpected medical " +
          "bill sit on the emergency side; a holiday does not.",
      },
      {
        title: "Borrowing is a tool with a price",
        body:
          "Using credit in an emergency is not a failure. It converts a problem " +
          "you cannot solve today into a smaller cost spread over months, and the " +
          "price of that conversion is interest. The useful thing is to know the " +
          "number before deciding, not after.",
      },
      {
        title: "Resilience is measured after the event",
        body:
          "The question that matters is not whether you met this cost, but what " +
          "you could meet if a second one arrived next week.",
      },
    ],
  },
  scenarios: [
    safetyNetScenario(
      "car-repair",
      "A $900 car repair",
      "Choose where the $900 comes from. You can combine sources, and you cannot draw more from a source than it holds.",
      1,
      CAR_REPAIR,
    ),
    safetyNetScenario(
      "income-reduction",
      "Two months of reduced hours",
      "Cover the $1,200 gap. Combining sources is allowed here too.",
      2,
      INCOME_REDUCTION,
    ),
  ],
  reflectionPrompt:
    "What would make you feel more financially prepared for an expense like this?",
  requiresReflection: true,
  published: true,
};
