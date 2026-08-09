/**
 * The single source of truth for FinLearnersLab's educational disclaimer.
 *
 * This exact wording is required product copy. It is defined once so that every
 * surface that must display it (homepage, lab pages, feedback panels, reflection
 * and completion states) renders identical text, and so a test can assert its
 * presence without duplicating the string.
 *
 * Safe to import from client components — it contains no configuration.
 */
export const EDUCATIONAL_DISCLAIMER =
  "FinLearnersLab provides educational simulations and general financial-literacy " +
  "information. It does not provide individualized financial, investment, tax, " +
  "or legal advice.";

/**
 * Shorter companion line used next to simulation results, where an assumed rate
 * or projection is on screen. Stage 2C/3 pair this with the specific assumptions
 * each calculator makes.
 */
export const SIMULATION_ASSUMPTION_NOTE =
  "Figures are illustrative and based on the stated assumptions. Simulated " +
  "outcomes do not predict or guarantee real-world results.";
