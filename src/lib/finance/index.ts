/**
 * FinLearnersLab's deterministic financial calculations.
 *
 * Every function here is pure: same input, same output, no I/O, no clock, no
 * randomness. No number a learner sees is ever produced by a language model.
 *
 * Each module documents the assumptions its maths rests on, and those assumptions
 * are surfaced to the learner alongside the results they produce.
 */

export * from "./money";
export * from "./budget";
export * from "./debt";
export * from "./growth";
