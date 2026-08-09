import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { contrastRatio, parseTokens } from "../support/contrast";

/**
 * Contrast guard for the design tokens.
 *
 * Accessibility requires WCAG AA contrast, and a palette is exactly the kind of
 * thing that gets nudged for aesthetic reasons months later. Reading the real
 * `globals.css` means this test fails the moment a token stops clearing AA —
 * rather than an axe run catching it once a page happens to use the pairing.
 *
 * Thresholds: 4.5:1 for body text (WCAG 1.4.3), 3:1 for meaningful UI boundaries
 * and focus indicators (WCAG 1.4.11).
 */

const CSS = readFileSync(
  fileURLToPath(new URL("../../src/app/globals.css", import.meta.url)),
  "utf8",
);

const { light, dark } = parseTokens(CSS);

const TEXT_MIN = 4.5;
const UI_MIN = 3;

/** Text tokens must clear AA against every surface they can legitimately sit on. */
const TEXT_ON_SURFACES: ReadonlyArray<[foreground: string, surfaces: string[]]> = [
  ["--finlab-ink", ["--finlab-bg", "--finlab-surface", "--finlab-surface-sunken"]],
  [
    "--finlab-ink-muted",
    ["--finlab-bg", "--finlab-surface", "--finlab-surface-sunken"],
  ],
  [
    "--finlab-ink-subtle",
    ["--finlab-bg", "--finlab-surface", "--finlab-surface-sunken"],
  ],
  ["--finlab-accent", ["--finlab-bg", "--finlab-surface"]],
];

/** Status colours are always rendered on their own wash. */
const STATUS_PAIRS: ReadonlyArray<[foreground: string, background: string]> = [
  ["--finlab-accent-on", "--finlab-accent"],
  ["--finlab-positive", "--finlab-positive-wash"],
  ["--finlab-caution", "--finlab-caution-wash"],
  ["--finlab-critical", "--finlab-critical-wash"],
];

/** Non-text UI: meaningful boundaries and the focus ring. */
const UI_PAIRS: ReadonlyArray<[foreground: string, background: string]> = [
  ["--finlab-border-strong", "--finlab-bg"],
  ["--finlab-border-strong", "--finlab-surface"],
  ["--finlab-focus", "--finlab-bg"],
  ["--finlab-focus", "--finlab-surface"],
];

function resolve(palette: Record<string, string>, token: string): string {
  const value = palette[token];
  if (!value) throw new Error(`Design token ${token} is not defined`);
  return value;
}

describe.each([
  ["light", light],
  ["dark", dark],
])("%s palette", (_name, palette) => {
  it("defines every token it is expected to define", () => {
    const required = [
      "--finlab-bg",
      "--finlab-surface",
      "--finlab-surface-sunken",
      "--finlab-border",
      "--finlab-border-strong",
      "--finlab-ink",
      "--finlab-ink-muted",
      "--finlab-ink-subtle",
      "--finlab-accent",
      "--finlab-accent-on",
      "--finlab-positive",
      "--finlab-caution",
      "--finlab-critical",
      "--finlab-focus",
    ];

    for (const token of required) {
      expect(palette[token], `${token} should be defined`).toBeTruthy();
    }
  });

  describe("body text meets WCAG AA (4.5:1)", () => {
    for (const [foreground, surfaces] of TEXT_ON_SURFACES) {
      for (const surface of surfaces) {
        it(`${foreground} on ${surface}`, () => {
          const ratio = contrastRatio(
            resolve(palette, foreground),
            resolve(palette, surface),
          );
          expect(ratio).toBeGreaterThanOrEqual(TEXT_MIN);
        });
      }
    }
  });

  describe("status text meets WCAG AA (4.5:1)", () => {
    for (const [foreground, background] of STATUS_PAIRS) {
      it(`${foreground} on ${background}`, () => {
        const ratio = contrastRatio(
          resolve(palette, foreground),
          resolve(palette, background),
        );
        expect(ratio).toBeGreaterThanOrEqual(TEXT_MIN);
      });
    }
  });

  describe("UI boundaries and focus meet WCAG AA (3:1)", () => {
    for (const [foreground, background] of UI_PAIRS) {
      it(`${foreground} on ${background}`, () => {
        const ratio = contrastRatio(
          resolve(palette, foreground),
          resolve(palette, background),
        );
        expect(ratio).toBeGreaterThanOrEqual(UI_MIN);
      });
    }
  });
});

describe("reduced motion", () => {
  it("is honoured globally rather than per-component", () => {
    expect(CSS).toContain("prefers-reduced-motion: reduce");
  });
});

describe("focus visibility", () => {
  it("defines a visible focus-visible outline", () => {
    expect(CSS).toMatch(/:focus-visible\s*\{[^}]*outline:/);
  });
});
