import type { Scenario } from "@/content/types";

/**
 * Turns an authored scenario into a form specification the browser can render.
 *
 * This exists so the client component stays generic: it renders fields and posts
 * an envelope, and knows nothing about budgets, APRs, or compounding. Adding a
 * scenario kind means describing its fields here, not writing new UI.
 *
 * Pure and free of `server-only`, so it can run on either side of the boundary.
 */

export type FormField =
  | {
      readonly kind: "money";
      readonly name: string;
      readonly label: string;
      readonly help?: string;
      readonly maxCents?: number;
      readonly defaultCents: number;
    }
  | {
      readonly kind: "choice";
      readonly name: string;
      readonly label: string;
      readonly help?: string;
      readonly options: ReadonlyArray<{
        readonly value: string;
        readonly label: string;
        readonly help?: string;
      }>;
      readonly defaultValue: string;
    }
  | {
      readonly kind: "numberChoice";
      readonly name: string;
      readonly label: string;
      readonly help?: string;
      readonly options: ReadonlyArray<{ readonly value: number; readonly label: string }>;
      readonly defaultValue: number;
    };

export interface FormSpec {
  /**
   * How to assemble the submission:
   *   `allocations` → `{ allocations: { field: cents, … } }`
   *   `flat`        → `{ field: value, … }`
   */
  readonly envelope: "allocations" | "flat";
  readonly fields: readonly FormField[];
  /** A running total to display, when the scenario has one. */
  readonly runningTotal?: {
    readonly label: string;
    readonly targetCents: number;
    readonly targetLabel: string;
  };
  readonly situation?: string;
}

interface CategoryLike {
  key: string;
  label: string;
  kind?: string;
  note?: string;
  availableCents?: number;
}

export function buildFormSpec(scenario: Scenario): FormSpec {
  const data = scenario.data as Record<string, unknown>;

  switch (scenario.kind) {
    case "budget_allocation": {
      const categories = (data["categories"] ?? []) as CategoryLike[];
      const income = Number(data["monthlyIncomeCents"] ?? 0);

      return {
        envelope: "allocations",
        situation: String(data["context"] ?? ""),
        runningTotal: {
          label: "Allocated so far",
          targetCents: income,
          targetLabel: "Monthly take-home pay",
        },
        fields: categories.map((category) => ({
          kind: "money" as const,
          name: category.key,
          label:
            category.kind === "fixed"
              ? `${category.label} (fixed)`
              : `${category.label} (variable)`,
          help: category.note,
          defaultCents: 0,
        })),
      };
    }

    case "funding_choice": {
      const sources = (data["sources"] ?? []) as CategoryLike[];
      const expense = Number(data["expenseCents"] ?? 0);

      return {
        envelope: "allocations",
        situation: String(data["situation"] ?? ""),
        runningTotal: {
          label: "Covered so far",
          targetCents: expense,
          targetLabel: String(data["expenseLabel"] ?? "Cost to cover"),
        },
        fields: sources.map((source) => ({
          kind: "money" as const,
          name: source.key,
          label: source.label,
          help: source.note,
          maxCents: source.availableCents,
          defaultCents: 0,
        })),
      };
    }

    case "debt_plan": {
      const bounds = (data["paymentBounds"] ?? {}) as {
        minCents?: number;
        maxCents?: number;
      };
      const minimum = Number(data["minimumPaymentCents"] ?? 0);

      return {
        envelope: "flat",
        situation: String(data["situation"] ?? ""),
        fields: [
          {
            kind: "money",
            name: "monthlyPaymentCents",
            label: "Monthly payment",
            help: `The statement minimum is $${(minimum / 100).toFixed(2)}. Try it, then try more.`,
            maxCents: bounds.maxCents,
            defaultCents: minimum,
          },
        ],
      };
    }

    case "growth_projection": {
      // Two shapes share this kind; the authored fields tell them apart.
      if ("allowedHorizonYears" in data) {
        const horizons = (data["allowedHorizonYears"] ?? []) as number[];
        const bounds = (data["contributionBounds"] ?? {}) as { maxCents?: number };

        return {
          envelope: "flat",
          situation: String(data["situation"] ?? ""),
          fields: [
            {
              kind: "money",
              name: "monthlyContributionCents",
              label: "Monthly contribution",
              help: "How much you set aside each month.",
              maxCents: bounds.maxCents,
              defaultCents: 20_000,
            },
            {
              kind: "numberChoice",
              name: "horizonYears",
              label: "Time horizon",
              help: "How long before you need the money.",
              options: horizons.map((years) => ({
                value: years,
                label: `${years} years`,
              })),
              defaultValue: horizons[0] ?? 10,
            },
          ],
        };
      }

      const profiles = (data["profiles"] ?? []) as Array<{
        key: string;
        label: string;
        description?: string;
      }>;
      const goalYears = (data["allowedGoalYears"] ?? []) as number[];

      return {
        envelope: "flat",
        situation: String(data["situation"] ?? ""),
        fields: [
          {
            kind: "choice",
            name: "profileKey",
            label: "How the money is held",
            options: profiles.map((profile) => ({
              value: profile.key,
              label: profile.label,
              help: profile.description,
            })),
            defaultValue: profiles[0]?.key ?? "",
          },
          {
            kind: "numberChoice",
            name: "goalYears",
            label: "How long the goal runs",
            options: goalYears.map((years) => ({
              value: years,
              label: `${years} years`,
            })),
            defaultValue: goalYears[0] ?? 5,
          },
        ],
      };
    }
  }
}
