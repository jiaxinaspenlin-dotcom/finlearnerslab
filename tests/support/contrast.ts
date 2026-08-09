/**
 * WCAG 2.x relative luminance and contrast ratio.
 *
 * Implemented here rather than pulled from a dependency so the design-token test
 * measures the same way the specification defines it, with no version drift.
 * See https://www.w3.org/TR/WCAG21/#dfn-relative-luminance
 */

function channels(hex: string): [number, number, number] {
  const value = hex.replace("#", "").trim();

  if (!/^[0-9a-fA-F]{6}$/.test(value)) {
    throw new Error(`Expected a 6-digit hex colour, received "${hex}"`);
  }

  return [0, 2, 4].map((offset) =>
    parseInt(value.slice(offset, offset + 2), 16) / 255,
  ) as [number, number, number];
}

function toLinear(channel: number): number {
  return channel <= 0.03928
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = channels(hex).map(toLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Extracts the `--finlearnerslab-*` custom properties from `globals.css`.
 *
 * Returns the light palette and the dark palette, where dark inherits every value
 * the dark media block does not override — which mirrors how the cascade actually
 * resolves them in the browser.
 */
export function parseTokens(css: string): {
  light: Record<string, string>;
  dark: Record<string, string>;
} {
  const rootBlocks = [...css.matchAll(/:root(?:[^{]*)\{([^}]*)\}/g)].map(
    (match) => match[1] ?? "",
  );

  if (rootBlocks.length < 2) {
    throw new Error(
      `Expected a light and a dark :root block in globals.css, found ${rootBlocks.length}`,
    );
  }

  const read = (block: string): Record<string, string> => {
    const tokens: Record<string, string> = {};
    for (const [, name, value] of block.matchAll(
      /(--finlearnerslab-[a-z-]+)\s*:\s*([^;]+);/g,
    )) {
      if (name && value) tokens[name] = value.trim();
    }
    return tokens;
  };

  const light = read(rootBlocks[0] ?? "");
  const dark = { ...light, ...read(rootBlocks[1] ?? "") };

  return { light, dark };
}
