import type { ObservationTone, ScenarioVisual } from "@/content/types";
import { formatCents } from "@/lib/finance/money";

/**
 * Deterministic result charts.
 *
 * Hand-written SVG rather than a charting library: these are three simple shapes,
 * and a dependency would cost the learner a large download for no gain. Nothing
 * animates, so there is no motion to suppress — the reduced-motion rule is
 * satisfied by construction rather than by a media query.
 *
 * Every chart is `aria-hidden` and paired with a real text equivalent in the DOM.
 * The chart is the convenience; the text is the information. A learner using a
 * screen reader, or one who simply prefers numbers, loses nothing.
 *
 * All values arrive precomputed from the server's evaluation. Nothing here
 * calculates a figure.
 */

const TONE_FILL: Record<ObservationTone, string> = {
  neutral: "var(--finlearnerslab-border-strong)",
  positive: "var(--finlearnerslab-accent)",
  caution: "var(--finlearnerslab-caution)",
  critical: "var(--finlearnerslab-critical)",
};

export function ScenarioChart({ visual }: { visual: ScenarioVisual }) {
  return (
    <figure className="mt-4 flex flex-col gap-3" data-testid="scenario-chart">
      {visual.kind === "allocation" ? <AllocationBar visual={visual} /> : null}
      {visual.kind === "series" ? <SeriesChart visual={visual} /> : null}
      {visual.kind === "comparison" ? <ComparisonBars visual={visual} /> : null}

      {/*
        The text equivalent. Visible to everyone rather than hidden behind
        `sr-only`: it is genuinely the clearer form for several of these.
      */}
      <figcaption className="text-sm text-ink-muted" data-testid="chart-summary">
        {visual.altText}
      </figcaption>
    </figure>
  );
}

/** Parts of a whole, against a cap. Segments plus a legend that names each one. */
function AllocationBar({
  visual,
}: {
  visual: Extract<ScenarioVisual, { kind: "allocation" }>;
}) {
  const total = visual.segments.reduce(
    (sum, segment) => sum + segment.valueCents,
    0,
  );
  const scale = Math.max(total, visual.capValueCents, 1);
  const overCap = total > visual.capValueCents;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span className="text-ink-muted">{visual.capLabel}</span>
        <span className="tabular-figure text-ink">
          {formatCents(visual.capValueCents)}
        </span>
      </div>

      <div
        aria-hidden="true"
        className="relative h-8 w-full overflow-hidden rounded-md bg-surface-sunken ring-1 ring-border-subtle"
      >
        <div className="flex h-full w-full">
          {visual.segments
            .filter((segment) => segment.valueCents > 0)
            .map((segment) => (
              <div
                key={segment.label}
                className="h-full border-r border-surface last:border-r-0"
                style={{
                  width: `${(segment.valueCents / scale) * 100}%`,
                  background: TONE_FILL[segment.tone],
                }}
              />
            ))}
        </div>

        {/* Where the cap sits, when the allocation runs past it. */}
        {overCap ? (
          <div
            className="absolute inset-y-0 w-0.5 bg-ink"
            style={{ left: `${(visual.capValueCents / scale) * 100}%` }}
          />
        ) : null}
      </div>

      <ul className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        {visual.segments
          .filter((segment) => segment.valueCents > 0)
          .map((segment) => (
            <li key={segment.label} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ background: TONE_FILL[segment.tone] }}
              />
              <span className="text-ink-muted">{segment.label}</span>
              <span className="tabular-figure ml-auto text-ink">
                {formatCents(segment.valueCents)}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

/** One or more lines over time, in a responsive viewBox. */
function SeriesChart({
  visual,
}: {
  visual: Extract<ScenarioVisual, { kind: "series" }>;
}) {
  const WIDTH = 640;
  const HEIGHT = 220;
  const PADDING = { top: 12, right: 12, bottom: 28, left: 56 };

  const allPoints = visual.series.flatMap((series) => series.points);
  if (allPoints.length === 0) return null;

  const maxX = Math.max(...allPoints.map((point) => point.x), 1);
  const maxY = Math.max(...allPoints.map((point) => point.y), 1);

  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;

  const toX = (x: number) => PADDING.left + (x / maxX) * plotWidth;
  const toY = (y: number) => PADDING.top + plotHeight - (y / maxY) * plotHeight;

  return (
    <div className="flex flex-col gap-3">
      {/*
        Scrolls inside itself on narrow screens; the page never scrolls sideways.
        `tabIndex` and a label make the scroll region keyboard reachable — without
        them a keyboard-only user cannot pan the chart at all (axe:
        scrollable-region-focusable).
      */}
      <div
        className="w-full overflow-x-auto"
        tabIndex={0}
        role="group"
        aria-label={`Chart: ${visual.altText}`}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="h-auto w-full min-w-[320px]"
          role="presentation"
          aria-hidden="true"
        >
          {[0, 0.5, 1].map((fraction) => (
            <g key={fraction}>
              <line
                x1={PADDING.left}
                x2={WIDTH - PADDING.right}
                y1={toY(maxY * fraction)}
                y2={toY(maxY * fraction)}
                stroke="var(--finlearnerslab-border)"
                strokeWidth="1"
              />
              <text
                x={PADDING.left - 8}
                y={toY(maxY * fraction) + 4}
                textAnchor="end"
                fill="var(--finlearnerslab-ink-subtle)"
                fontSize="11"
              >
                {formatCents(Math.round(maxY * fraction))}
              </text>
            </g>
          ))}

          <text
            x={PADDING.left}
            y={HEIGHT - 6}
            fill="var(--finlearnerslab-ink-subtle)"
            fontSize="11"
          >
            0
          </text>
          <text
            x={WIDTH - PADDING.right}
            y={HEIGHT - 6}
            textAnchor="end"
            fill="var(--finlearnerslab-ink-subtle)"
            fontSize="11"
          >
            {maxX} {visual.xLabel.toLowerCase()}
          </text>

          {visual.series.map((series) => (
            <polyline
              key={series.label}
              fill="none"
              stroke={TONE_FILL[series.tone]}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={series.points
                .map((point) => `${toX(point.x)},${toY(point.y)}`)
                .join(" ")}
            />
          ))}
        </svg>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {visual.series.map((series) => (
          <li key={series.label} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-0.5 w-5 rounded-full"
              style={{ background: TONE_FILL[series.tone] }}
            />
            <span className="text-ink-muted">{series.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Side-by-side magnitudes, as labelled horizontal bars. */
function ComparisonBars({
  visual,
}: {
  visual: Extract<ScenarioVisual, { kind: "comparison" }>;
}) {
  const max = Math.max(...visual.bars.map((bar) => bar.valueCents), 1);

  return (
    <ul className="flex flex-col gap-3">
      {visual.bars.map((bar) => (
        <li key={bar.label} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-sm font-medium text-ink">{bar.label}</span>
            <span className="tabular-figure text-sm text-ink">
              {formatCents(bar.valueCents)}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="h-3 w-full overflow-hidden rounded-full bg-surface-sunken ring-1 ring-border-subtle"
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.max((bar.valueCents / max) * 100, 1)}%`,
                background: TONE_FILL[bar.tone],
              }}
            />
          </div>
          <p className="text-xs text-ink-subtle">{bar.caption}</p>
        </li>
      ))}
    </ul>
  );
}
