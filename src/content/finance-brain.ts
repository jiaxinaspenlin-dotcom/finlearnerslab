/**
 * Finance Brain — the concept map behind the four labs.
 *
 * Every concept here is drawn from what the labs already teach. Nothing was
 * invented to make the graph larger: a concept map that contains ideas the
 * curriculum never covers is decoration, and it would send a learner looking for
 * a lesson that does not exist.
 *
 * Every relationship carries a short verb phrase. An unlabelled line between two
 * boxes tells a learner that two things are somehow related, which they already
 * assumed; the label is the teaching.
 *
 * This module is plain data with no configuration and no credentials, so it is
 * safe to import from either side of the client boundary.
 */

/** Thematic clusters, matching how the labs group the material. */
export const CONCEPT_CLUSTERS = [
  { key: "money-management", label: "Money Management" },
  { key: "resilience", label: "Financial Resilience" },
  { key: "borrowing", label: "Borrowing & Debt" },
  { key: "growth", label: "Saving & Investing" },
] as const;

export type ClusterKey = (typeof CONCEPT_CLUSTERS)[number]["key"];

export interface Concept {
  readonly id: string;
  readonly label: string;
  readonly cluster: ClusterKey;
  /** Plain-language definition. No jargon that is not itself a concept here. */
  readonly definition: string;
  readonly whyItMatters: string;
  readonly example: string;
  /** The lab that practises this concept, if one does. */
  readonly labSlug: string | null;
}

export interface Relationship {
  readonly from: string;
  /** A verb phrase that reads as a sentence: "<from> <label> <to>". */
  readonly label: string;
  readonly to: string;
}

export const CONCEPTS: readonly Concept[] = [
  // --- Money management ----------------------------------------------------
  {
    id: "income",
    label: "Income",
    cluster: "money-management",
    definition:
      "Money coming in over a period, after tax — what you actually have to work with.",
    whyItMatters:
      "Every allocation decision is bounded by it. Income is the ceiling that makes budgeting a set of tradeoffs rather than a wish list.",
    example:
      "Take-home pay of $3,400 a month is the total that housing, food, savings, and everything else has to fit inside.",
    labSlug: "build-a-budget",
  },
  {
    id: "budgeting",
    label: "Budgeting",
    cluster: "money-management",
    definition:
      "Deciding in advance where money goes, rather than discovering afterwards where it went.",
    whyItMatters:
      "A budget is not a rule about percentages. It is a set of decisions, and its value is that they are made deliberately.",
    example:
      "Assigning $150 a month to emergency savings before the month starts, rather than saving whatever happens to be left.",
    labSlug: "build-a-budget",
  },
  {
    id: "fixed-expenses",
    label: "Fixed expenses",
    cluster: "money-management",
    definition:
      "Costs that stay roughly the same each month and are hard to change quickly — rent, insurance, a contract.",
    whyItMatters:
      "The size of the fixed share determines how much room you have to react to a bad month. Only the variable part can move at short notice.",
    example: "Rent of $1,150 does not change because a car repair arrived.",
    labSlug: "build-a-budget",
  },
  {
    id: "variable-expenses",
    label: "Variable expenses",
    cluster: "money-management",
    definition:
      "Costs that move with your choices — groceries, entertainment, discretionary spending.",
    whyItMatters:
      "This is the part of a budget that can absorb a surprise, which is why its size is a measure of flexibility rather than of virtue.",
    example: "Cutting back on eating out for a month to cover an unexpected bill.",
    labSlug: "build-a-budget",
  },
  {
    id: "cash-flow",
    label: "Cash flow",
    cluster: "money-management",
    definition:
      "The timing of money in and money out — not just how much, but when.",
    whyItMatters:
      "A plan can be affordable over a year and still fail in a particular week, because a bill arrived before the pay did.",
    example:
      "Having $450 in checking with rent due in eleven days is a different situation from having $450 the day after rent clears.",
    labSlug: "build-a-budget",
  },

  // --- Financial resilience ------------------------------------------------
  {
    id: "emergency-fund",
    label: "Emergency fund",
    cluster: "resilience",
    definition:
      "Money set aside specifically for costs you could not predict, kept where you can reach it immediately.",
    whyItMatters:
      "It converts an emergency from a debt with interest attached into an inconvenience.",
    example: "$600 saved covers most of a $900 car repair without borrowing.",
    labSlug: "build-your-safety-net",
  },
  {
    id: "liquidity",
    label: "Liquidity",
    cluster: "resilience",
    definition:
      "How quickly money becomes spendable without losing value.",
    whyItMatters:
      "An emergency fund trades growth for availability on purpose. Money that takes a week to reach cannot do this job.",
    example:
      "Cash in a savings account is liquid. Something you would have to sell first, at whatever price it fetches that day, is not.",
    labSlug: "build-your-safety-net",
  },
  {
    id: "planned-cost",
    label: "Planned cost",
    cluster: "resilience",
    definition:
      "A cost you can see coming, even if the exact date is not fixed — an annual premium, a renewal, a known repair.",
    whyItMatters:
      "Saving toward predictable costs separately keeps them from draining the fund meant for genuine surprises.",
    example:
      "An insurance premium due every August is not an emergency, however inconvenient its timing.",
    labSlug: "build-your-safety-net",
  },
  {
    id: "resilience",
    label: "Financial resilience",
    cluster: "resilience",
    definition:
      "What you could still absorb after meeting the cost in front of you.",
    whyItMatters:
      "The question that matters is not whether you met this cost, but what you could meet if a second one arrived next week.",
    example:
      "Covering a repair entirely from savings leaves you solvent but with no buffer for the following month.",
    labSlug: "build-your-safety-net",
  },

  // --- Borrowing and debt --------------------------------------------------
  {
    id: "credit",
    label: "Credit",
    cluster: "borrowing",
    definition:
      "Using money that is not yours yet, in exchange for repaying it with interest.",
    whyItMatters:
      "Credit is a tool with a price, not a failure. Knowing the price before deciding is what makes it a choice.",
    example:
      "Putting a $900 repair on a card solves today's problem and adds a cost that arrives over the following months.",
    labSlug: "build-your-safety-net",
  },
  {
    id: "debt",
    label: "Debt",
    cluster: "borrowing",
    definition: "A balance owed, which grows by interest until it is repaid.",
    whyItMatters:
      "Debt converts future income into present spending. The size of that conversion is set by the rate and by how long you carry it.",
    example: "A $4,200 balance carried at 21.9% APR.",
    labSlug: "cost-of-debt",
  },
  {
    id: "apr",
    label: "APR",
    cluster: "borrowing",
    definition:
      "An annual percentage rate. A lender applies a share of it each period — FinLearnersLab uses the nominal monthly rate, APR ÷ 12.",
    whyItMatters:
      "It is the price of the borrowing, and it is charged on whatever is still owed, every month.",
    example: "21.9% APR is about 1.825% a month, which on $4,200 is roughly $77.",
    labSlug: "cost-of-debt",
  },
  {
    id: "interest",
    label: "Interest",
    cluster: "borrowing",
    definition: "The amount a balance costs for the period it is carried.",
    whyItMatters:
      "Every payment covers interest first. Only what is left over reduces what you owe, which is why payment size matters more than it looks.",
    example: "$77 of a $200 payment goes to interest; $123 reduces the balance.",
    labSlug: "cost-of-debt",
  },
  {
    id: "monthly-payment",
    label: "Monthly payment",
    cluster: "borrowing",
    definition: "What you pay toward a balance each month.",
    whyItMatters:
      "It is the single lever with the largest effect on total cost, because everything above the interest attacks the principal directly.",
    example:
      "Raising a payment from $84 to $200 changes both the payoff date and the total interest substantially.",
    labSlug: "cost-of-debt",
  },
  {
    id: "minimum-payment",
    label: "Minimum payment",
    cluster: "borrowing",
    definition:
      "The smallest payment that keeps an account in good standing — interest plus a thin slice of principal.",
    whyItMatters:
      "A minimum is designed to keep a balance alive, not to end it. Paying it is not a mistake, but it is not a payoff plan.",
    example: "An $84 minimum on a $4,200 balance barely exceeds the monthly interest.",
    labSlug: "cost-of-debt",
  },
  {
    id: "payoff-time",
    label: "Payoff time",
    cluster: "borrowing",
    definition: "How long a balance takes to reach zero at a given payment.",
    whyItMatters:
      "When a payment does not exceed the monthly interest, there is no payoff time at all — the balance holds or grows.",
    example:
      "At $50 a month against $77 of interest, the balance never falls, so no payoff date exists to calculate.",
    labSlug: "cost-of-debt",
  },
  {
    id: "borrowing-cost",
    label: "Total borrowing cost",
    cluster: "borrowing",
    definition:
      "Everything paid over the life of a debt, beyond the amount borrowed.",
    whyItMatters:
      "It is the number that says what borrowing actually cost, as opposed to what it felt like month to month.",
    example:
      "Clearing $4,200 might mean paying $5,100 in total — $900 of which bought nothing.",
    labSlug: "cost-of-debt",
  },

  // --- Saving and investing ------------------------------------------------
  {
    id: "saving",
    label: "Saving",
    cluster: "growth",
    definition:
      "Setting money aside where its value stays predictable and it remains available.",
    whyItMatters:
      "Saving prioritises the money being there and being worth what you expect — the right tool for an emergency fund or a near-term goal.",
    example: "Building toward a trip three years away.",
    labSlug: "make-your-money-work",
  },
  {
    id: "investing",
    label: "Investing",
    cluster: "growth",
    definition:
      "Accepting that value can fall, in exchange for the possibility of growth over longer periods.",
    whyItMatters:
      "It answers a different question from saving. Neither is the better one; they suit different time horizons.",
    example: "Money not needed for decades has time for a fall to be recovered.",
    labSlug: "make-your-money-work",
  },
  {
    id: "compounding",
    label: "Compounding",
    cluster: "growth",
    definition:
      "Growth calculated on the balance, including growth already earned.",
    whyItMatters:
      "Early contributions do more work than later ones — not because they are larger, but because they have longer to compound.",
    example:
      "The same monthly amount over thirty years produces far more growth than over ten, under the same assumption.",
    labSlug: "make-your-money-work",
  },
  {
    id: "time-horizon",
    label: "Time horizon",
    cluster: "growth",
    definition: "How long before the money is needed.",
    whyItMatters:
      "It usually drives how much variation a goal can tolerate — more than the size of the contribution does.",
    example: "Money needed in three years and money needed in thirty are different problems.",
    labSlug: "make-your-money-work",
  },
  {
    id: "risk",
    label: "Risk",
    cluster: "growth",
    definition:
      "The range of outcomes a choice can produce, including worse ones.",
    whyItMatters:
      "Higher potential return comes with a wider range. Any projection showing a single number is hiding the range that actually matters.",
    example:
      "A hypothetical band of −4% to 14% is a far wider spread than one of 1.5% to 2.5%.",
    labSlug: "make-your-money-work",
  },
  {
    id: "diversification",
    label: "Diversification",
    cluster: "growth",
    definition: "Spreading money across many unrelated holdings.",
    whyItMatters:
      "It does not remove the possibility of loss. It removes the situation where one outcome decides everything.",
    example:
      "With many holdings, no single bad result determines the whole outcome.",
    labSlug: "make-your-money-work",
  },
  {
    id: "concentration",
    label: "Concentration",
    cluster: "growth",
    definition: "Depending on a single holding for the outcome.",
    whyItMatters:
      "It widens the range in both directions — markedly better, or markedly worse, than a spread position.",
    example:
      "One holding deciding everything is what makes the range of results so wide.",
    labSlug: "make-your-money-work",
  },
];

export const RELATIONSHIPS: readonly Relationship[] = [
  // Money management
  { from: "income", label: "is allocated by", to: "budgeting" },
  { from: "budgeting", label: "separates", to: "fixed-expenses" },
  { from: "budgeting", label: "separates", to: "variable-expenses" },
  { from: "fixed-expenses", label: "reduces flexibility in", to: "cash-flow" },
  { from: "variable-expenses", label: "can absorb pressure on", to: "cash-flow" },
  { from: "budgeting", label: "can fund", to: "emergency-fund" },
  { from: "budgeting", label: "can fund", to: "monthly-payment" },

  // Resilience
  { from: "emergency-fund", label: "depends on", to: "liquidity" },
  { from: "emergency-fund", label: "reduces reliance on", to: "credit" },
  { from: "planned-cost", label: "should not draw on", to: "emergency-fund" },
  { from: "emergency-fund", label: "builds", to: "resilience" },
  { from: "liquidity", label: "determines", to: "resilience" },
  { from: "cash-flow", label: "is protected by", to: "emergency-fund" },

  // Borrowing
  { from: "credit", label: "creates", to: "debt" },
  { from: "apr", label: "sets the price of", to: "debt" },
  { from: "apr", label: "determines", to: "interest" },
  { from: "interest", label: "is paid before", to: "monthly-payment" },
  { from: "monthly-payment", label: "determines", to: "payoff-time" },
  { from: "minimum-payment", label: "is the smallest", to: "monthly-payment" },
  { from: "minimum-payment", label: "extends", to: "payoff-time" },
  { from: "interest", label: "accumulates into", to: "borrowing-cost" },
  { from: "payoff-time", label: "multiplies", to: "borrowing-cost" },
  { from: "debt", label: "competes with", to: "saving" },

  // Growth
  { from: "saving", label: "prioritises", to: "liquidity" },
  { from: "investing", label: "accepts", to: "risk" },
  { from: "compounding", label: "is amplified by", to: "time-horizon" },
  { from: "time-horizon", label: "influences tolerance for", to: "risk" },
  { from: "diversification", label: "reduces", to: "concentration" },
  { from: "concentration", label: "widens", to: "risk" },
  { from: "investing", label: "relies on", to: "compounding" },
  { from: "saving", label: "suits a short", to: "time-horizon" },
];

/** Validates the graph at module load: no edge may point at a missing concept. */
function validateGraph(): void {
  const ids = new Set(CONCEPTS.map((concept) => concept.id));

  if (ids.size !== CONCEPTS.length) {
    throw new Error("Finance Brain has duplicate concept ids");
  }

  for (const relationship of RELATIONSHIPS) {
    if (!ids.has(relationship.from) || !ids.has(relationship.to)) {
      throw new Error(
        `Finance Brain relationship references a missing concept: ${relationship.from} → ${relationship.to}`,
      );
    }
    if (relationship.from === relationship.to) {
      throw new Error(`Finance Brain relationship loops on ${relationship.from}`);
    }
  }

  // An isolated concept would be unreachable in the graph view.
  for (const concept of CONCEPTS) {
    const connected = RELATIONSHIPS.some(
      (relationship) =>
        relationship.from === concept.id || relationship.to === concept.id,
    );
    if (!connected) {
      throw new Error(`Finance Brain concept "${concept.id}" has no relationships`);
    }
  }
}

validateGraph();

export function getConcept(id: string): Concept | undefined {
  return CONCEPTS.find((concept) => concept.id === id);
}

/** Every relationship touching a concept, in both directions. */
export function relationshipsFor(id: string): {
  readonly outgoing: readonly Relationship[];
  readonly incoming: readonly Relationship[];
} {
  return {
    outgoing: RELATIONSHIPS.filter((relationship) => relationship.from === id),
    incoming: RELATIONSHIPS.filter((relationship) => relationship.to === id),
  };
}
