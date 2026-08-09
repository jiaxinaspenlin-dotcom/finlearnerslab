# FinLearnersLab — Learning design

Status: **implemented (Stages 2C and 3).**

---

## 1. Premise

People do not learn personal finance by reading percentages. They learn it by making a
decision, seeing what it costs them, and being told why.

So FinLearnersLab is built around decisions rather than content. Every lab puts the learner in
a concrete situation, asks them to commit to a choice, and then explains the tradeoffs
that choice created. Long textbook-style passages are deliberately avoided.

## 2. The loop

Every lab implements the same twelve steps:

1. Lab title
2. Learning objectives
3. Concise concept explanation
4. Interactive scenario
5. Learner decision
6. Submission
7. `quiz_submitted` event
8. Immediate feedback
9. Explanation of consequences and tradeoffs
10. Retry or continue
11. Short reflection
12. Completion → `lesson_completed` event

**A learner cannot complete a lab without at least one meaningful interactive
submission.** This is enforced server-side: completion is refused unless every scenario
marked `required` has a persisted `Attempt`. It is a pedagogical rule first — a lab you
can click past teaches nothing — and it is also what guarantees the non-heartbeat event
the integration needs.

## 3. Interface language

Thematic labels are always paired with plain language, never used in place of it.

| Term | Where it appears |
| --- | --- |
| Experiment | A lab as a whole |
| Scenario | The situation the learner is placed in |
| Observation | What the numbers show after a decision |
| Decision | The learner's committed choice |
| Result | Deterministic outcome of that decision |
| Why this matters | The explanation of tradeoffs |
| Try again | Retry |
| Lab notebook | The learner's own record |
| Reflection | The closing written prompt |
| Progress | The learner's own completion only |

## 4. The labs

### Lab 01 — Build a Budget

**Objectives.** Distinguish fixed from variable expenses. Distinguish needs from wants.
Allocate income intentionally. Understand savings tradeoffs. Understand that budgets
depend on individual circumstances.

**Scenario.** The learner receives a realistic monthly after-tax income and allocates it
across housing, utilities, groceries, transportation, insurance, entertainment, savings,
debt repayment, and discretionary spending. The running total and remaining balance are
visible at all times.

**Feedback explains.** Whether expenses exceed income. What share is going to fixed
costs. Whether any savings exist. Whether debt repayment is included. What tradeoffs the
allocation creates.

> **Design constraint.** FinLearnersLab does **not** present one universal budgeting percentage
> as "the correct answer". There is no 50/30/20 grading. Feedback is scenario-specific
> reasoning about *this* allocation against *this* income and *these* obligations.

### Lab 02 — Build Your Safety Net

**Objectives.** Understand what emergency funds are for. Understand liquidity.
Distinguish planned costs from emergencies. Understand financial resilience. Compare
using savings against borrowing.

**Scenarios.** A $900 unexpected car repair. A temporary reduction in work hours. An
unexpected medical or family expense. Emergency travel.

**Choices.** Use emergency savings. Use the regular checking balance. Delay optional
spending. Use credit. Combine approaches.

**Feedback explains.** Liquidity. Borrowing cost. Opportunity cost. Resilience after the
event.

> **Design constraint.** Learners are never shamed for choosing credit. Credit is a real
> tool with a real price; FinLearnersLab states the price and the tradeoff.

### Lab 03 — Understand the Cost of Debt

**Objectives.** Understand APR. Understand interest accumulation. Understand minimum
payments. Compare repayment strategies. Understand total borrowing cost.

**Inputs.** Balance, APR, monthly payment.

**Outputs.** Estimated monthly interest. Approximate payoff time. Total interest. The
effect of increasing the payment.

**Stated assumptions.** The monthly rate is the nominal `APR ÷ 12`, not an effective
annual rate. Interest accrues monthly on the outstanding balance. No fees, no rate
changes, no new borrowing during repayment. When a payment never exceeds accruing
interest, the simulator says the balance does not amortise rather than producing a
number.

### Lab 04 — Make Your Money Work

**Objectives.** Understand compound growth. Understand time horizon. Understand
diversification. Understand risk and return. Distinguish saving from investing.

**Scenarios.** A short-term goal against a long-term goal. Concentration against
diversification, conceptually. The impact of time on compounding. Different risk
tolerances, in fictional situations.

> **Design constraints.** No individual securities are ever named or recommended. No
> return is ever implied to be guaranteed. Every assumed rate is labelled explicitly as
> a hypothetical assumption, on screen, next to the number it produced.

## 5. Feedback design

Feedback is **deterministic**. The same decision always produces the same result and the
same explanation, because it is computed by pure tested functions rather than generated.

Each feedback panel carries four things: what the learner chose, what it produced, why
that matters, and what the tradeoff was. Retry is always available and never penalised —
retrying is the point of a laboratory.

## 6. Progress

The learner sees labs available, labs started, labs completed, their current lab,
scenarios attempted, and recent activity.

**There is no leaderboard, no ranking, no score, and no comparison against other
learners.** Progress describes the learner's own completion, and nothing else. A
learner's attempts, reflections, and progress are private to them.

## 7. Internal analytics

FinLearnersLab records richer internal events for its own understanding: `lab_opened`,
`concept_viewed`, `scenario_opened`, `option_selected`, `decision_submitted`,
`feedback_viewed`, `scenario_retried`, `reflection_submitted`, `lab_completed`.

These live in `InternalActivity` and are **never** sent to Ludwitt. The platform accepts
four event names, and FinLearnersLab sends only those four.

## 8. Accessibility as a learning requirement

A learner who cannot operate the interface cannot learn from it, so accessibility is
treated as part of the learning design rather than a polish pass.

- Semantic HTML and a correct heading hierarchy.
- Full keyboard operation, with a visible focus state that is never removed.
- Properly labelled form controls and accessible validation messages.
- Accessible sliders where sliders are used — **and drag-and-drop is never the only way
  to complete an allocation.** Every allocation can be typed.
- WCAG AA contrast. No information carried by colour alone; status always has a label.
- Reduced-motion support, honoured globally.
- Mobile responsiveness.
- Charts carry textual equivalents, and every result has a screen-reader-readable
  summary.

## 9a. Finance Brain

A supplemental concept map, not a second curriculum. 24 concepts and 31 labelled
relationships, all drawn from what the four labs already teach — nothing was invented
to make the graph larger, because a map containing ideas the curriculum never covers
sends a learner looking for a lesson that does not exist.

Every edge carries a verb phrase, so a connection reads as a sentence: *emergency
fund reduces reliance on credit*. An unlabelled line would only tell a learner that
two things are somehow related, which they already assumed.

Concept state is derived from existing progress — `Not explored`, `Explored`,
`Practised` — with no numeric mastery score and no comparison between learners. Node
size and brightness are uniform for the same reason: they must never read as a
ranking.

## 9. Financial disclaimer

Displayed clearly:

> FinLearnersLab provides educational simulations and general financial-literacy information.
> It does not provide individualized financial, investment, tax, or legal advice.

FinLearnersLab does not give personalised recommendations, does not tell learners to buy
specific securities, and does not imply that simulated outcomes guarantee real-world
outcomes. The simulations are simplified teaching models and are described as such.
