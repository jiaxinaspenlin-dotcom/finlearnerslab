import { z } from "zod";

import {
  comparePaymentIncrease,
  formatCents,
  monthlyInterest,
  payoffBalanceSeries,
  simulatePayoff,
  type Cents,
} from "@/lib/finance";
import {
  defineScenario,
  type LabDefinition,
  type Figure,
  type Observation,
  type ScenarioResult,
  type ScenarioVisual,
} from "../types";

/**
 * Lab 03 — Understand the Cost of Debt.
 *
 * Every number here comes from `src/lib/finance/debt.ts`: pure, tested,
 * deterministic. The single most important case the lab teaches is the one where
 * the payment does not exceed the monthly interest — the simulator reports that
 * as "never clears" rather than producing a very large month count, because a
 * large number would imply an end that does not exist.
 */

interface DebtScenarioData {
  readonly situation: string;
  readonly balanceCents: Cents;
  readonly aprPercent: number;
  readonly minimumPaymentCents: Cents;
  readonly comparisonIncreaseCents: Cents;
  readonly paymentBounds: { readonly minCents: Cents; readonly maxCents: Cents };
}

const SCENARIO_DATA: DebtScenarioData = {
  situation:
    "You have $4,200 on a credit card at 21.9% APR. The statement lists a " +
    "minimum payment of $84. Nothing new is being charged to the card.",
  balanceCents: 420_000,
  aprPercent: 21.9,
  minimumPaymentCents: 8_400,
  comparisonIncreaseCents: 5_000,
  paymentBounds: { minCents: 1_000, maxCents: 500_000 },
};

const debtResponseSchema = z
  .object({
    monthlyPaymentCents: z
      .number()
      .int({ error: "must be a whole number of cents" })
      .min(SCENARIO_DATA.paymentBounds.minCents, {
        error: "is below the smallest payment this scenario accepts",
      })
      .max(SCENARIO_DATA.paymentBounds.maxCents, {
        error: "is larger than this scenario allows",
      }),
  })
  .strict();

type DebtResponse = z.infer<typeof debtResponseSchema>;

function evaluateDebtPlan(
  response: DebtResponse,
  data: DebtScenarioData,
): ScenarioResult {
  const payment = response.monthlyPaymentCents;

  const firstMonthInterest = monthlyInterest(data.balanceCents, data.aprPercent);
  const chosen = simulatePayoff({
    balanceCents: data.balanceCents,
    aprPercent: data.aprPercent,
    monthlyPaymentCents: payment,
  });
  const minimum = simulatePayoff({
    balanceCents: data.balanceCents,
    aprPercent: data.aprPercent,
    monthlyPaymentCents: data.minimumPaymentCents,
  });
  const comparison = comparePaymentIncrease(
    {
      balanceCents: data.balanceCents,
      aprPercent: data.aprPercent,
      monthlyPaymentCents: payment,
    },
    data.comparisonIncreaseCents,
  );

  const observations: Observation[] = [];
  const figures: Figure[] = [
    {
      label: "Interest in the first month",
      value: formatCents(firstMonthInterest),
      raw: firstMonthInterest,
    },
    { label: "Your monthly payment", value: formatCents(payment), raw: payment },
  ];

  // --- What the APR actually costs per month ------------------------------
  observations.push({
    id: "apr-meaning",
    tone: "neutral",
    title: `${data.aprPercent}% APR is ${formatCents(firstMonthInterest)} in the first month`,
    body:
      `APR is an annual rate; the card charges a share of it each month. Here ` +
      `that is ${data.aprPercent}% ÷ 12 applied to the ` +
      `${formatCents(data.balanceCents)} balance, or ` +
      `${formatCents(firstMonthInterest)}. Every payment covers that interest ` +
      `first — only what is left over reduces what you owe.`,
  });

  // --- The case that matters most -----------------------------------------
  if (!chosen.amortizes) {
    observations.push({
      id: "does-not-amortize",
      tone: "critical",
      title: "At this payment, the balance never goes down",
      body:
        `Interest is ${formatCents(firstMonthInterest)} in the first month and ` +
        `your payment is ${formatCents(payment)}. When a payment does not exceed ` +
        `the interest, none of it reaches the principal — the balance stays where ` +
        `it is or grows, and there is no payoff date to calculate. ` +
        `${
          chosen.reason === "PAYMENT_DOES_NOT_COVER_INTEREST" &&
          chosen.shortfallPerMonthCents > 0
            ? `You are ${formatCents(chosen.shortfallPerMonthCents)} a month short of standing still.`
            : "Paying exactly the interest holds the balance in place indefinitely."
        }`,
    });
  } else {
    figures.push({
      label: "Months to pay off",
      value: `${chosen.months}`,
      raw: chosen.months,
    });
    figures.push({
      label: "Total interest",
      value: formatCents(chosen.totalInterestCents),
      raw: chosen.totalInterestCents,
    });
    figures.push({
      label: "Total paid",
      value: formatCents(chosen.totalPaidCents),
      raw: chosen.totalPaidCents,
    });

    const years = Math.floor(chosen.months / 12);
    const months = chosen.months % 12;
    const duration =
      years > 0
        ? `${years} year${years === 1 ? "" : "s"}${months > 0 ? ` and ${months} month${months === 1 ? "" : "s"}` : ""}`
        : `${chosen.months} month${chosen.months === 1 ? "" : "s"}`;

    observations.push({
      id: "payoff",
      tone: "neutral",
      title: `Paid off in ${duration}`,
      body:
        `You would pay ${formatCents(chosen.totalPaidCents)} in total to clear a ` +
        `${formatCents(data.balanceCents)} balance — ` +
        `${formatCents(chosen.totalInterestCents)} of that is interest, which is ` +
        `the price of the borrowing itself rather than anything you bought.`,
    });
  }

  // --- Minimum payments ---------------------------------------------------
  if (payment > data.minimumPaymentCents) {
    if (minimum.amortizes && chosen.amortizes) {
      observations.push({
        id: "versus-minimum",
        tone: "positive",
        title: `Paying the ${formatCents(data.minimumPaymentCents)} minimum instead would take ${minimum.months} months`,
        body:
          `That is ${minimum.months - chosen.months} months longer and ` +
          `${formatCents(minimum.totalInterestCents - chosen.totalInterestCents)} ` +
          `more interest than your plan. A minimum payment is designed to keep the ` +
          `account current, not to clear the balance quickly.`,
      });
    } else if (!minimum.amortizes) {
      observations.push({
        id: "minimum-does-not-clear",
        tone: "caution",
        title: "The minimum payment alone would not clear this balance",
        body:
          `At ${formatCents(data.minimumPaymentCents)} a month against ` +
          `${formatCents(minimum.firstMonthInterestCents)} of interest, the ` +
          `minimum does not reduce the principal. Your payment does.`,
      });
    }
  } else if (payment === data.minimumPaymentCents) {
    observations.push({
      id: "at-minimum",
      tone: "neutral",
      title: "You chose the minimum payment",
      body:
        "A minimum payment keeps the account in good standing. It is calculated " +
        "to cover interest plus a small slice of principal, which is why it " +
        "stretches the balance over a long period.",
    });
  }

  // --- The effect of paying a little more ---------------------------------
  if (comparison.monthsSaved !== null && comparison.interestSavedCents !== null) {
    observations.push({
      id: "payment-increase",
      tone: "positive",
      title: `Adding ${formatCents(data.comparisonIncreaseCents)} a month saves ${formatCents(comparison.interestSavedCents)}`,
      body:
        `Increasing the payment to ` +
        `${formatCents(payment + data.comparisonIncreaseCents)} would clear the ` +
        `balance ${comparison.monthsSaved} months sooner. The extra goes entirely ` +
        `at the principal, so the effect is larger than the extra amount suggests.`,
    });

    figures.push({
      label: `Interest saved by paying ${formatCents(data.comparisonIncreaseCents)} more`,
      value: formatCents(comparison.interestSavedCents),
      raw: comparison.interestSavedCents,
    });
  } else if (comparison.increased.amortizes && !chosen.amortizes) {
    observations.push({
      id: "increase-rescues",
      tone: "positive",
      title: `Adding ${formatCents(data.comparisonIncreaseCents)} a month would clear it in ${comparison.increased.months} months`,
      body:
        "The same balance goes from never reducing to having a payoff date, " +
        "because the payment finally exceeds the interest. That threshold is the " +
        "difference between carrying a balance and repaying one.",
    });
  }

  // --- Charts, built only from what the simulator actually produced --------
  const visuals: ScenarioVisual[] = [];

  if (chosen.amortizes) {
    const chosenSeries = payoffBalanceSeries({
      balanceCents: data.balanceCents,
      aprPercent: data.aprPercent,
      monthlyPaymentCents: payment,
    });
    const increasedSeries = comparison.increased.amortizes
      ? payoffBalanceSeries({
          balanceCents: data.balanceCents,
          aprPercent: data.aprPercent,
          monthlyPaymentCents: payment + data.comparisonIncreaseCents,
        })
      : [];

    visuals.push({
      kind: "series",
      xLabel: "Months",
      yLabel: "Balance",
      altText:
        `Balance falls from ${formatCents(data.balanceCents)} to zero over ` +
        `${chosen.months} months at ${formatCents(payment)} a month` +
        (increasedSeries.length > 0
          ? `, or over ${(comparison.increased as { months: number }).months} months at ` +
            `${formatCents(payment + data.comparisonIncreaseCents)} a month.`
          : "."),
      series: [
        {
          label: `${formatCents(payment)} a month`,
          tone: "neutral",
          points: chosenSeries.map((point) => ({
            x: point.month,
            y: point.balanceCents,
          })),
        },
        ...(increasedSeries.length > 0
          ? [
              {
                label: `${formatCents(payment + data.comparisonIncreaseCents)} a month`,
                tone: "positive" as const,
                points: increasedSeries.map((point) => ({
                  x: point.month,
                  y: point.balanceCents,
                })),
              },
            ]
          : []),
      ],
    });

    visuals.push({
      kind: "comparison",
      altText:
        `Of ${formatCents(chosen.totalPaidCents)} paid in total, ` +
        `${formatCents(data.balanceCents)} is the balance itself and ` +
        `${formatCents(chosen.totalInterestCents)} is interest.`,
      bars: [
        {
          label: "The balance",
          valueCents: data.balanceCents,
          caption: "What you actually borrowed",
          tone: "neutral",
        },
        {
          label: "Interest",
          valueCents: chosen.totalInterestCents,
          caption: "The price of borrowing it",
          tone: "caution",
        },
      ],
    });
  } else {
    // No payoff curve exists. Show why, in the same visual language, rather than
    // drawing a line that stops arbitrarily and implies an ending.
    visuals.push({
      kind: "comparison",
      altText:
        `Your payment of ${formatCents(payment)} is compared with the first ` +
        `month's interest of ${formatCents(firstMonthInterest)}. The payment does ` +
        `not exceed the interest, so the balance never falls.`,
      bars: [
        {
          label: "Your payment",
          valueCents: payment,
          caption: "What you pay each month",
          tone: "critical",
        },
        {
          label: "Interest each month",
          valueCents: firstMonthInterest,
          caption: "What the balance costs before any payment",
          tone: "neutral",
        },
      ],
    });
  }

  const summary = chosen.amortizes
    ? `Paying ${formatCents(payment)} a month clears the ` +
      `${formatCents(data.balanceCents)} balance in ${chosen.months} months, with ` +
      `${formatCents(chosen.totalInterestCents)} of interest and ` +
      `${formatCents(chosen.totalPaidCents)} paid in total.`
    : `Paying ${formatCents(payment)} a month does not clear the ` +
      `${formatCents(data.balanceCents)} balance, because the first month's ` +
      `interest alone is ${formatCents(firstMonthInterest)}.`;

  return {
    headline: chosen.amortizes
      ? `${chosen.months} months, ${formatCents(chosen.totalInterestCents)} interest`
      : "This payment never clears the balance",
    summary,
    figures,
    observations,
    visuals,
    assumptions: [
      "The monthly rate is the nominal APR ÷ 12. It is not an effective annual rate and does not compound daily.",
      "Interest accrues once a month on the balance carried into that month, and the payment is made after it accrues.",
      "No fees, no penalty rate, no rate changes, and nothing new charged to the card.",
      "A real statement will differ. These figures show the shape of the cost, not a lender's ledger.",
    ],
  };
}

export const understandTheCostOfDebt: LabDefinition = {
  slug: "cost-of-debt",
  order: 3,
  title: "Lab 03 — Understand the Cost of Debt",
  shortDescription:
    "Choose a monthly payment on a real balance and watch what it does to the payoff date and the total cost.",
  objectives: [
    "Understand what an APR means month to month",
    "Understand how interest accumulates on a carried balance",
    "Understand what a minimum payment is designed to do",
    "Compare repayment strategies by time and total cost",
    "Recognise when a payment is too small to reduce the balance at all",
  ],
  concept: {
    summary:
      "Interest is the price of using money that is not yours. On a carried " +
      "balance it is charged every month, on whatever is still owed — which is why " +
      "the size of the payment changes the total cost so much more than it looks.",
    points: [
      {
        title: "APR, per month",
        body:
          "An APR is an annual percentage rate. A card applies a share of it each " +
          "month — here, APR ÷ 12 on the balance carried into that month. A 21.9% " +
          "APR is about 1.825% a month, which on $4,200 is roughly $76 before any " +
          "payment is made.",
      },
      {
        title: "Payments hit interest first",
        body:
          "Each payment covers that month's interest before anything reduces the " +
          "principal. Only the part above the interest lowers what you owe, which " +
          "is why a small increase in payment has an outsized effect.",
      },
      {
        title: "Minimum payments are not payoff plans",
        body:
          "A minimum is set to keep an account current — interest plus a thin " +
          "slice of principal. Paying it is not a mistake, but it is designed to " +
          "keep the balance alive, not to end it.",
      },
      {
        title: "Below the interest, nothing moves",
        body:
          "If a payment is less than or equal to the month's interest, none of it " +
          "reaches the principal. The balance holds or grows, and there is no " +
          "payoff date at all. This is the single most important threshold in " +
          "consumer debt.",
      },
    ],
  },
  scenarios: [
    defineScenario<DebtScenarioData, DebtResponse>({
      slug: "repayment-plan",
      title: "Choose a monthly payment",
      prompt:
        "Pick what you would pay each month against the $4,200 balance. Try the " +
        "minimum, then try more, and compare what changes.",
      order: 1,
      required: true,
      kind: "debt_plan",
      data: SCENARIO_DATA,
      responseSchema: debtResponseSchema,
      evaluate: evaluateDebtPlan,
    }),
  ],
  reflectionPrompt: "What surprised you most about the effect of payment size?",
  requiresReflection: true,
  published: true,
};
