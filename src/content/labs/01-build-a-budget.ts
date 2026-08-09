import { z } from "zod";

import {
  budgetTotals,
  categoryShares,
  formatCents,
  remainingCash,
  sharePercent,
  type Cents,
} from "@/lib/finance";
import {
  defineScenario,
  type LabDefinition,
  type Observation,
  type ScenarioResult,
} from "../types";

/**
 * Lab 01 — Build a Budget.
 *
 * The design constraint that shapes every line of feedback below: FinLearnersLab does NOT
 * grade an allocation against a universal budgeting percentage. There is no
 * 50/30/20 rule here and no score. What a given share of income means depends on
 * the income, the obligations, and the person — so the feedback states what THIS
 * allocation does and what it trades away, and lets the learner judge.
 */

interface BudgetCategory {
  readonly key: string;
  readonly label: string;
  /** Fixed costs are hard to change month to month; variable ones flex. */
  readonly kind: "fixed" | "variable";
  readonly role: "need" | "want" | "saving" | "debt";
  readonly note: string;
}

interface BudgetScenarioData {
  readonly monthlyIncomeCents: Cents;
  readonly context: string;
  readonly categories: readonly BudgetCategory[];
  readonly outstandingDebt: {
    readonly balanceCents: Cents;
    readonly aprPercent: number;
    readonly minimumPaymentCents: Cents;
  };
}

const CATEGORIES: readonly BudgetCategory[] = [
  {
    key: "housing",
    label: "Housing",
    kind: "fixed",
    role: "need",
    note: "Your share of rent is $1,150. Changing it means moving or finding a housemate.",
  },
  {
    key: "utilities",
    label: "Utilities",
    kind: "fixed",
    role: "need",
    note: "Electricity, water, and internet ran about $165 a month last year.",
  },
  {
    key: "groceries",
    label: "Groceries",
    kind: "variable",
    role: "need",
    note: "You cook most nights. This moves with how you shop.",
  },
  {
    key: "transportation",
    label: "Transportation",
    kind: "variable",
    role: "need",
    note: "Fuel, transit, and upkeep. Some of this flexes; getting to work does not.",
  },
  {
    key: "insurance",
    label: "Insurance",
    kind: "fixed",
    role: "need",
    note: "Health and renters cover, billed monthly at $140.",
  },
  {
    key: "entertainment",
    label: "Entertainment",
    kind: "variable",
    role: "want",
    note: "Streaming, going out, hobbies.",
  },
  {
    key: "emergency_savings",
    label: "Emergency savings",
    kind: "variable",
    role: "saving",
    note: "Money set aside for costs you did not plan for. You have none saved yet.",
  },
  {
    key: "debt_repayment",
    label: "Debt repayment",
    kind: "variable",
    role: "debt",
    note: "Toward the credit card balance. The minimum due is $58.",
  },
  {
    key: "discretionary",
    label: "Other discretionary",
    kind: "variable",
    role: "want",
    note: "Clothes, gifts, everything that does not fit above.",
  },
];

const SCENARIO_DATA: BudgetScenarioData = {
  monthlyIncomeCents: 340_000,
  context:
    "You take home $3,400 a month after tax. You have a $2,900 credit-card " +
    "balance at 22.9% APR, and nothing set aside for emergencies yet.",
  categories: CATEGORIES,
  outstandingDebt: {
    balanceCents: 290_000,
    aprPercent: 22.9,
    minimumPaymentCents: 5_800,
  },
};

/** Guards against absurd input without constraining a realistic budget. */
const MAX_CATEGORY_CENTS = 5_000_000;

const allocationShape = Object.fromEntries(
  CATEGORIES.map((category) => [
    category.key,
    z
      .number()
      .int({ error: "must be a whole number of cents" })
      .min(0, { error: "cannot be negative" })
      .max(MAX_CATEGORY_CENTS, { error: "is larger than this scenario allows" }),
  ]),
);

const budgetResponseSchema = z
  .object({
    // `strict` so an unknown category cannot be smuggled in and silently counted.
    allocations: z.object(allocationShape).strict(),
  })
  // `strict` on the ENVELOPE too. Without it, a forged field alongside the answer
  // — `result`, `completed`, `userId` — is silently stripped rather than refused.
  // Stripping is safe (the evaluator never reads it), but refusing is honest: a
  // submission that tries to assert something it has no business asserting is a
  // bad submission, not a slightly untidy one.
  .strict();

type BudgetResponse = z.infer<typeof budgetResponseSchema>;

function evaluateBudget(
  response: BudgetResponse,
  data: BudgetScenarioData,
): ScenarioResult {
  const allocations = response.allocations as Record<string, Cents>;

  const fixedKeys = data.categories
    .filter((category) => category.kind === "fixed")
    .map((category) => category.key);

  const totals = budgetTotals(allocations, fixedKeys);
  const remaining = remainingCash(data.monthlyIncomeCents, totals.totalAllocatedCents);
  const shares = categoryShares(allocations, data.monthlyIncomeCents);

  const savingsCents = allocations["emergency_savings"] ?? 0;
  const debtCents = allocations["debt_repayment"] ?? 0;
  const wantsCents = data.categories
    .filter((category) => category.role === "want")
    .reduce((sum, category) => sum + (allocations[category.key] ?? 0), 0);

  const fixedShare =
    data.monthlyIncomeCents === 0 ? 0 : totals.fixedCents / data.monthlyIncomeCents;
  const savingsShare =
    data.monthlyIncomeCents === 0 ? 0 : savingsCents / data.monthlyIncomeCents;

  const observations: Observation[] = [];

  // --- Does the plan fit inside the income? -------------------------------
  if (remaining < 0) {
    observations.push({
      id: "overspent",
      tone: "critical",
      title: "This plan spends more than it earns",
      body:
        `You allocated ${formatCents(totals.totalAllocatedCents)} against ` +
        `${formatCents(data.monthlyIncomeCents)} of take-home pay — ` +
        `${formatCents(Math.abs(remaining))} more than you have. A month like ` +
        `this has to be covered from somewhere: savings if there are any, or ` +
        `borrowing if there are not.`,
    });
  } else if (remaining === 0) {
    observations.push({
      id: "fully-allocated",
      tone: "neutral",
      title: "Every dollar has a job",
      body:
        "You allocated your income exactly. Nothing is unassigned, which means " +
        "any cost you did not plan for has to displace something you did.",
    });
  } else {
    observations.push({
      id: "unallocated",
      tone: "neutral",
      title: `${formatCents(remaining)} is still unassigned`,
      body:
        `Money left unassigned tends to get spent without a decision. Naming a ` +
        `job for it — even "keep as buffer" — is what makes it a choice.`,
    });
  }

  // --- What the fixed share means for flexibility -------------------------
  observations.push({
    id: "fixed-share",
    tone: "neutral",
    title: `${sharePercent(fixedShare)}% of your income is committed to fixed costs`,
    body:
      `Housing, utilities, and insurance come to ${formatCents(totals.fixedCents)}. ` +
      `Fixed costs are the part you cannot easily change in a bad month, so this ` +
      `share is what determines how much room you have to react. The remaining ` +
      `${formatCents(data.monthlyIncomeCents - totals.fixedCents)} is where every ` +
      `adjustment has to come from.`,
  });

  // --- Savings ------------------------------------------------------------
  if (savingsCents === 0) {
    observations.push({
      id: "no-savings",
      tone: "caution",
      title: "Nothing is going to emergency savings",
      body:
        "You start this scenario with nothing set aside. With no savings and no " +
        "monthly contribution, the next unplanned cost has to be absorbed by " +
        "cutting elsewhere that month or by borrowing. That is a workable plan " +
        "in a month where money is tight — it is worth knowing it is the plan.",
    });
  } else {
    observations.push({
      id: "savings-present",
      tone: "positive",
      title: `${formatCents(savingsCents)} a month toward emergency savings`,
      body:
        `At this rate you would have ${formatCents(savingsCents * 6)} after six ` +
        `months, which is ${sharePercent(savingsShare)}% of each month's income ` +
        `going toward absorbing surprises instead of borrowing for them.`,
    });
  }

  // --- Debt ---------------------------------------------------------------
  if (debtCents === 0) {
    observations.push({
      id: "no-debt-payment",
      tone: "caution",
      title: "No payment toward the credit-card balance",
      body:
        `The ${formatCents(data.outstandingDebt.balanceCents)} balance carries ` +
        `${data.outstandingDebt.aprPercent}% APR, and the minimum due is ` +
        `${formatCents(data.outstandingDebt.minimumPaymentCents)}. Paying nothing ` +
        `means the balance grows and a missed minimum can add fees. Lab 03 works ` +
        `through what different payment sizes actually cost.`,
    });
  } else if (debtCents < data.outstandingDebt.minimumPaymentCents) {
    observations.push({
      id: "below-minimum",
      tone: "caution",
      title: "This is less than the minimum due",
      body:
        `You allocated ${formatCents(debtCents)} against a minimum of ` +
        `${formatCents(data.outstandingDebt.minimumPaymentCents)}. Paying under ` +
        `the minimum is treated as a missed payment by most lenders.`,
    });
  } else {
    const above = debtCents - data.outstandingDebt.minimumPaymentCents;
    observations.push({
      id: "debt-payment",
      tone: "positive",
      title: `${formatCents(debtCents)} toward the balance`,
      body:
        above > 0
          ? `That is ${formatCents(above)} more than the minimum. Everything above ` +
            `the minimum goes at the principal rather than the interest, which is ` +
            `what shortens the payoff.`
          : "That covers the minimum due, which keeps the account current. " +
            "Anything above it would start reducing the balance faster.",
    });
  }

  // --- The tradeoff actually made -----------------------------------------
  if (wantsCents > 0 && savingsCents + debtCents > 0) {
    observations.push({
      id: "tradeoff",
      tone: "neutral",
      title: "The tradeoff you made",
      body:
        `${formatCents(wantsCents)} went to entertainment and other discretionary ` +
        `spending, and ${formatCents(savingsCents + debtCents)} went to savings ` +
        `and debt together. Neither number is right or wrong on its own — they are ` +
        `the same dollars, spent on the present or on next month's flexibility.`,
    });
  }

  const summary =
    remaining < 0
      ? `You allocated ${formatCents(totals.totalAllocatedCents)}, which is ` +
        `${formatCents(Math.abs(remaining))} more than your ` +
        `${formatCents(data.monthlyIncomeCents)} income. ` +
        `${formatCents(totals.fixedCents)} is fixed cost, ` +
        `${formatCents(savingsCents)} is savings, and ${formatCents(debtCents)} is ` +
        `debt repayment.`
      : `You allocated ${formatCents(totals.totalAllocatedCents)} of your ` +
        `${formatCents(data.monthlyIncomeCents)} income, leaving ` +
        `${formatCents(remaining)} unassigned. ${formatCents(totals.fixedCents)} is ` +
        `fixed cost, ${formatCents(savingsCents)} is savings, and ` +
        `${formatCents(debtCents)} is debt repayment.`;

  return {
    headline:
      remaining < 0
        ? `Overspent by ${formatCents(Math.abs(remaining))}`
        : `${formatCents(remaining)} unassigned`,
    summary,
    figures: [
      {
        label: "Total allocated",
        value: formatCents(totals.totalAllocatedCents),
        raw: totals.totalAllocatedCents,
      },
      {
        label: remaining < 0 ? "Overspent by" : "Remaining",
        value: formatCents(Math.abs(remaining)),
        raw: remaining,
      },
      {
        label: "Fixed costs",
        value: `${formatCents(totals.fixedCents)} (${sharePercent(fixedShare)}%)`,
        raw: totals.fixedCents,
      },
      {
        label: "Variable costs",
        value: formatCents(totals.variableCents),
        raw: totals.variableCents,
      },
      {
        label: "Emergency savings",
        value: `${formatCents(savingsCents)} (${sharePercent(savingsShare)}%)`,
        raw: savingsCents,
      },
      {
        label: "Debt repayment",
        value: formatCents(debtCents),
        raw: debtCents,
      },
      {
        label: "Housing share of income",
        value: `${sharePercent(shares["housing"] ?? 0)}%`,
        raw: shares["housing"] ?? 0,
      },
    ],
    observations,
    visuals: [
      {
        kind: "allocation",
        capLabel: "Monthly take-home pay",
        capValueCents: data.monthlyIncomeCents,
        segments: data.categories.map((category) => ({
          label: category.label,
          valueCents: allocations[category.key] ?? 0,
          tone:
            category.role === "saving" || category.role === "debt"
              ? "positive"
              : category.kind === "fixed"
                ? "neutral"
                : "caution",
        })),
        altText:
          `Allocation against ${formatCents(data.monthlyIncomeCents)} of income: ` +
          data.categories
            .map(
              (category) =>
                `${category.label} ${formatCents(allocations[category.key] ?? 0)}`,
            )
            .join(", ") +
          `. Total ${formatCents(totals.totalAllocatedCents)}, ` +
          (remaining < 0
            ? `overspent by ${formatCents(Math.abs(remaining))}.`
            : `${formatCents(remaining)} unassigned.`),
      },
    ],
    assumptions: [
      "This is one month, with no irregular costs such as annual bills or a car repair.",
      "Take-home pay is treated as fixed and already after tax.",
      "FinLearnersLab does not score your allocation against a standard budgeting percentage — what a share of income means depends on your circumstances.",
    ],
  };
}

export const buildABudget: LabDefinition = {
  slug: "build-a-budget",
  order: 1,
  title: "Lab 01 — Build a Budget",
  shortDescription:
    "Allocate a month of take-home pay across real categories and see what each choice trades away.",
  objectives: [
    "Distinguish fixed expenses from variable ones",
    "Distinguish needs from wants in a concrete situation",
    "Allocate income intentionally rather than by default",
    "See the tradeoff between spending now, saving, and repaying debt",
  ],
  concept: {
    summary:
      "A budget is not a rule about percentages. It is a set of decisions about " +
      "where a finite amount of money goes, made in advance rather than by accident.",
    points: [
      {
        title: "Fixed and variable",
        body:
          "Fixed costs stay roughly the same each month and are hard to change " +
          "quickly — rent, insurance, a phone contract. Variable costs move with " +
          "your choices. When money gets tight, only the variable part can respond " +
          "in the short term, so the size of the fixed part sets your flexibility.",
      },
      {
        title: "Needs and wants",
        body:
          "The line is not always obvious, and it moves with circumstance. " +
          "Transportation is a need if it is how you reach work. The useful " +
          "question is not \"is this frivolous\" but \"what happens if this stops\".",
      },
      {
        title: "Every allocation is a tradeoff",
        body:
          "Money assigned to one category is unavailable to another. Saving is " +
          "spending on future flexibility; repaying debt is buying back future " +
          "income that interest would otherwise take.",
      },
      {
        title: "There is no universal correct split",
        body:
          "Popular rules of thumb are starting points, not answers. Someone with " +
          "high rent in an expensive city and someone with a paid-off home cannot " +
          "follow the same percentages, and neither is doing it wrong.",
      },
    ],
  },
  scenarios: [
    defineScenario<BudgetScenarioData, BudgetResponse>({
      slug: "monthly-allocation",
      title: "Allocate one month",
      prompt:
        "You take home $3,400 this month. Decide what goes where. The running " +
        "total and what is left are shown as you go.",
      order: 1,
      required: true,
      kind: "budget_allocation",
      data: SCENARIO_DATA,
      responseSchema: budgetResponseSchema,
      evaluate: evaluateBudget,
    }),
  ],
  reflectionPrompt: "What tradeoff did you make in your budget, and why?",
  requiresReflection: true,
  published: true,
};
