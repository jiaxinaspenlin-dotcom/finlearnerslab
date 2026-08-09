/**
 * Money primitives.
 *
 * FinLearnersLab represents money as INTEGER CENTS everywhere. Floating-point dollars
 * accumulate error that is invisible in a demo and wrong in a lesson about money,
 * so amounts only become fractional inside a calculation and are rounded back to
 * whole cents at a defined boundary.
 *
 * These functions are pure and deterministic: no I/O, no clock, no randomness,
 * and never a language model. A financial-literacy product that is plausibly
 * wrong about a number is worse than one that shows no number at all.
 */

/** An integer number of cents. Negative values represent a shortfall. */
export type Cents = number;

/** Raised when an input could not describe a real amount, rate, or duration. */
export class FinanceInputError extends Error {
  readonly field: string;

  constructor(field: string, message: string) {
    super(`${field} ${message}`);
    this.name = "FinanceInputError";
    this.field = field;
  }
}

/**
 * Rounds to whole cents, half away from zero.
 *
 * Half-up on positive values is what people expect when they check a figure by
 * hand; JavaScript's `Math.round` rounds half toward +∞, which would round −0.5
 * to −0 and quietly bias negative amounts. Explicit beats surprising.
 */
export function roundToCents(value: number): Cents {
  if (!Number.isFinite(value)) {
    throw new FinanceInputError("amount", "must be a finite number");
  }
  return value >= 0 ? Math.floor(value + 0.5) : -Math.floor(-value + 0.5);
}

/** Validates an amount that may be negative (a balance, a remainder). */
export function assertCents(value: number, field: string): Cents {
  if (!Number.isFinite(value)) {
    throw new FinanceInputError(field, "must be a finite number");
  }
  if (!Number.isInteger(value)) {
    throw new FinanceInputError(field, "must be a whole number of cents");
  }
  return value;
}

/** Validates an amount that cannot sensibly be negative (income, a payment). */
export function assertNonNegativeCents(value: number, field: string): Cents {
  const cents = assertCents(value, field);
  if (cents < 0) {
    throw new FinanceInputError(field, "must not be negative");
  }
  return cents;
}

/**
 * Validates an annual percentage rate, expressed as a PERCENT (22.99, not 0.2299).
 *
 * The upper bound catches the common mistake of passing a decimal fraction where
 * a percent was expected — it cannot catch the reverse, so the unit is stated in
 * every signature that takes one.
 */
export function assertAprPercent(value: number, field = "aprPercent"): number {
  if (!Number.isFinite(value)) {
    throw new FinanceInputError(field, "must be a finite number");
  }
  if (value < 0) {
    throw new FinanceInputError(field, "must not be negative");
  }
  if (value > 1000) {
    throw new FinanceInputError(
      field,
      "must be expressed as a percent (for example 22.99), not a fraction",
    );
  }
  return value;
}

/** Validates a whole number of periods (months, years). */
export function assertWholePeriods(value: number, field: string): number {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new FinanceInputError(field, "must be a whole number");
  }
  if (value < 0) {
    throw new FinanceInputError(field, "must not be negative");
  }
  return value;
}

/**
 * Parses a dollar string typed by a learner into whole cents.
 *
 * Deliberately string-based rather than `Math.round(parseFloat(v) * 100)`:
 * `1150.05 * 100` is `115004.99999999999` in IEEE-754, which rounds to the wrong
 * cent. Splitting on the decimal point avoids the float entirely.
 *
 * Returns `null` for anything that is not a plain, non-negative amount, so a
 * caller must handle bad input rather than receiving a silent zero.
 */
export function dollarsToCents(input: string): Cents | null {
  const trimmed = input.trim().replace(/[$,\s]/g, "");
  if (trimmed === "") return 0;

  if (!/^\d*(?:\.\d{0,2})?$/.test(trimmed)) return null;

  const [whole = "0", fraction = ""] = trimmed.split(".");
  if (whole === "" && fraction === "") return null;

  const cents =
    Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0") || "0");

  return Number.isSafeInteger(cents) ? cents : null;
}

/** Renders cents as a bare dollar amount for a text input (no symbol, no commas). */
export function centsToInputValue(cents: Cents): string {
  return (cents / 100).toFixed(2);
}

/** Formats cents as a display string. Presentation only — never fed back into maths. */
export function formatCents(
  cents: Cents,
  { currency = "USD", locale = "en-US" }: { currency?: string; locale?: string } = {},
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  }).format(cents / 100);
}
