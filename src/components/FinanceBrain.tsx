"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  CONCEPTS,
  CONCEPT_CLUSTERS,
  RELATIONSHIPS,
  type Concept,
} from "@/content/finance-brain";
import { CLUSTER_LABEL, LAYOUT_BY_ID, VIEWBOX } from "@/lib/finance-brain/layout";

/**
 * Finance Brain — an explorable map of the concepts the labs teach.
 *
 * Two equal views, not a graph with a fallback:
 *
 *  * GRAPH shows spatial structure — which ideas cluster, which bridge clusters.
 *  * LIST shows the same concepts and the same labelled relationships as ordinary
 *    semantic HTML.
 *
 * Neither is a second-class citizen. The list is not a concession; for a lot of
 * people it is the better view, and it is what makes this information reachable
 * without a pointer, without colour, and without spatial reasoning.
 *
 * Layout is precomputed and fixed (see `lib/finance-brain/layout.ts`), so nodes
 * do not drift, jitter, or rearrange between visits — and there is no animation
 * to disable under reduced motion, because nothing animates after render.
 */

export type ConceptState = "not_explored" | "explored" | "practiced";

const STATE_LABEL: Record<ConceptState, string> = {
  not_explored: "Not explored",
  explored: "Explored",
  practiced: "Practised",
};

const STATE_CLASS: Record<ConceptState, string> = {
  not_explored: "border-border-strong bg-surface-sunken text-ink-muted",
  explored: "border-caution bg-caution-wash text-caution",
  practiced: "border-positive bg-positive-wash text-positive",
};

/** Node fill by state. Always paired with a text label — never colour alone. */
const NODE_FILL: Record<ConceptState, string> = {
  not_explored: "var(--finlearnerslab-surface-sunken)",
  explored: "var(--finlearnerslab-caution-wash)",
  practiced: "var(--finlearnerslab-positive-wash)",
};

const NODE_STROKE: Record<ConceptState, string> = {
  not_explored: "var(--finlearnerslab-border-strong)",
  explored: "var(--finlearnerslab-caution)",
  practiced: "var(--finlearnerslab-positive)",
};

interface Props {
  readonly states: Record<string, ConceptState>;
  readonly labTitles: Record<string, string>;
}

type View = "graph" | "list";

/**
 * Whether the viewport is narrow, read as an external store.
 *
 * `useSyncExternalStore` rather than an effect that calls `setState`: an effect
 * would cause a cascading render, and a lazy `useState` initialiser reading
 * `window` would break server rendering. The server snapshot is `false`, so the
 * graph renders server-side and a narrow client switches to the list on hydration.
 */
function useIsNarrowViewport(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia("(max-width: 640px)");
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(max-width: 640px)").matches,
    () => false,
  );
}

export function FinanceBrain({ states, labTitles }: Props) {
  const isNarrow = useIsNarrowViewport();
  // `null` means "follow the viewport"; an explicit choice always wins.
  const [chosenView, setChosenView] = useState<View | null>(null);
  const view: View = chosenView ?? (isNarrow ? "list" : "graph");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  const stateOf = useCallback(
    (id: string): ConceptState => states[id] ?? "not_explored",
    [states],
  );

  const selected = useMemo(
    () => CONCEPTS.find((concept) => concept.id === selectedId) ?? null,
    [selectedId],
  );

  /**
   * Concepts directly connected to the selection, so the graph can dim the rest.
   * Highlighting is accompanied by the list of connections in the panel, so it is
   * never the only way to learn what is related.
   */
  const connectedIds = useMemo(() => {
    if (!selectedId) return null;
    const ids = new Set<string>([selectedId]);
    for (const relationship of RELATIONSHIPS) {
      if (relationship.from === selectedId) ids.add(relationship.to);
      if (relationship.to === selectedId) ids.add(relationship.from);
    }
    return ids;
  }, [selectedId]);

  /**
   * Opens a concept and records how the learner got there.
   *
   * Opening a concept and FOLLOWING A CONNECTION to reach it are different
   * actions: the second says the learner is tracing how ideas relate, which is
   * exactly what the map is for. Both are FinLearnersLab-internal analytics and neither
   * reaches Ludwitt.
   */
  const open = useCallback(
    (id: string, via: "concept_opened" | "relationship_viewed" = "concept_opened") => {
      setSelectedId(id);
      void fetch("/api/finance-brain/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activity: via, conceptId: id }),
      }).catch(() => {
        // Internal analytics only. A failure must never interrupt exploring.
      });
    },
    [],
  );

  const select = useCallback((id: string) => open(id, "concept_opened"), [open]);
  const follow = useCallback(
    (id: string) => open(id, "relationship_viewed"),
    [open],
  );

  // Move focus to the panel when a concept opens, so keyboard and screen-reader
  // users are taken to the content rather than left where they were.
  useEffect(() => {
    if (selected) panelRef.current?.focus();
  }, [selected]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="View"
          className="inline-flex rounded-lg border border-border-strong p-1"
        >
          {(["graph", "list"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setChosenView(option)}
              aria-pressed={view === option}
              className={`min-h-11 rounded-md px-4 py-2 text-sm font-medium ${
                view === option
                  ? "bg-accent text-accent-on"
                  : "text-ink-muted hover:bg-surface-sunken"
              }`}
              data-testid={`view-${option}`}
            >
              {option === "graph" ? "Graph view" : "List view"}
            </button>
          ))}
        </div>

        {view === "graph" ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((value) => Math.min(value + 0.2, 2))}
              className="min-h-11 min-w-11 rounded-lg border border-border-strong px-3 text-ink hover:bg-surface-sunken"
              aria-label="Zoom in"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setZoom((value) => Math.max(value - 0.2, 0.6))}
              className="min-h-11 min-w-11 rounded-lg border border-border-strong px-3 text-ink hover:bg-surface-sunken"
              aria-label="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setSelectedId(null);
              }}
              className="min-h-11 rounded-lg border border-border-strong px-3 text-sm text-ink hover:bg-surface-sunken"
              data-testid="reset-view"
            >
              Reset view
            </button>
          </div>
        ) : null}

        <p className="text-sm text-ink-subtle">
          {CONCEPTS.length} concepts · {RELATIONSHIPS.length} connections
        </p>
      </div>

      <Legend />

      {view === "graph" ? (
        <GraphView
          zoom={zoom}
          selectedId={selectedId}
          connectedIds={connectedIds}
          stateOf={stateOf}
          onSelect={select}
          panelId={panelId}
        />
      ) : (
        <ListView stateOf={stateOf} onSelect={select} selectedId={selectedId} />
      )}

      <ConceptPanel
        id={panelId}
        ref={panelRef}
        concept={selected}
        stateOf={stateOf}
        labTitles={labTitles}
        onFollow={follow}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {(Object.keys(STATE_LABEL) as ConceptState[]).map((state) => (
        <li key={state} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-full border-2"
            style={{
              background: NODE_FILL[state],
              borderColor: NODE_STROKE[state],
            }}
          />
          <span className="text-ink-muted">{STATE_LABEL[state]}</span>
        </li>
      ))}
    </ul>
  );
}

function GraphView({
  zoom,
  selectedId,
  connectedIds,
  stateOf,
  onSelect,
  panelId,
}: {
  zoom: number;
  selectedId: string | null;
  connectedIds: Set<string> | null;
  stateOf: (id: string) => ConceptState;
  onSelect: (id: string) => void;
  panelId: string;
}) {
  const width = VIEWBOX.width / zoom;
  const height = VIEWBOX.height / zoom;
  const offsetX = (VIEWBOX.width - width) / 2;
  const offsetY = (VIEWBOX.height - height) / 2;

  return (
    <div
      className="overflow-x-auto rounded-xl border border-border-subtle bg-surface"
      tabIndex={0}
      role="group"
      aria-label="Concept graph, scrollable"
    >
      <svg
        viewBox={`${offsetX} ${offsetY} ${width} ${height}`}
        className="h-[520px] w-full min-w-[640px]"
        role="group"
        aria-label="Finance Brain concept graph. Each concept is a button; activate one to open its details."
      >
        {/* Edges first, so nodes sit above them. */}
        <g>
          {RELATIONSHIPS.map((relationship) => {
            const from = LAYOUT_BY_ID.get(relationship.from);
            const to = LAYOUT_BY_ID.get(relationship.to);
            if (!from || !to) return null;

            const dimmed =
              connectedIds !== null &&
              !(
                connectedIds.has(relationship.from) &&
                connectedIds.has(relationship.to)
              );

            return (
              <line
                key={`${relationship.from}-${relationship.label}-${relationship.to}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke="var(--finlearnerslab-border-strong)"
                strokeWidth={dimmed ? 0.8 : 1.6}
                opacity={dimmed ? 0.2 : 0.75}
              />
            );
          })}
        </g>

        <g>
          {CONCEPTS.map((concept) => {
            const position = LAYOUT_BY_ID.get(concept.id);
            if (!position) return null;

            const state = stateOf(concept.id);
            const dimmed = connectedIds !== null && !connectedIds.has(concept.id);
            const isSelected = selectedId === concept.id;

            return (
              <g
                key={concept.id}
                opacity={dimmed ? 0.28 : 1}
                className="cursor-pointer"
              >
                {/*
                  A real <button> inside <foreignObject> would be heavier; an SVG
                  <g> with role="button" and tabIndex is focusable, activatable by
                  keyboard, and carries an accessible name.
                */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`${concept.label}. ${STATE_LABEL[state]}. ${CLUSTER_LABEL[concept.cluster]}.`}
                  aria-pressed={isSelected}
                  aria-controls={panelId}
                  onClick={() => onSelect(concept.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelect(concept.id);
                    }
                  }}
                  className="focus-visible:outline-none"
                >
                  <circle
                    cx={position.x}
                    cy={position.y}
                    // Size is uniform: it must never read as a mastery ranking.
                    r={isSelected ? 13 : 10}
                    fill={NODE_FILL[state]}
                    stroke={isSelected ? "var(--finlearnerslab-focus)" : NODE_STROKE[state]}
                    strokeWidth={isSelected ? 4 : 2.5}
                  />
                  <text
                    x={position.x}
                    y={position.y - 18}
                    textAnchor="middle"
                    fontSize="13"
                    fill="var(--finlearnerslab-ink)"
                    className="pointer-events-none select-none"
                  >
                    {concept.label}
                  </text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}

/**
 * The same concepts and relationships as semantic HTML.
 *
 * Grouped by cluster, with every relationship written as a full sentence, so the
 * structure of the graph survives without any spatial information at all.
 */
function ListView({
  stateOf,
  onSelect,
  selectedId,
}: {
  stateOf: (id: string) => ConceptState;
  onSelect: (id: string) => void;
  selectedId: string | null;
}) {
  const labelOf = (id: string) =>
    CONCEPTS.find((concept) => concept.id === id)?.label ?? id;

  return (
    <div className="flex flex-col gap-6" data-testid="finance-brain-list">
      {CONCEPT_CLUSTERS.map((cluster) => {
        const members = CONCEPTS.filter(
          (concept) => concept.cluster === cluster.key,
        );

        return (
          <section key={cluster.key} aria-labelledby={`cluster-${cluster.key}`}>
            <h3
              id={`cluster-${cluster.key}`}
              className="text-lg font-semibold text-ink"
            >
              {cluster.label}
            </h3>

            <ul className="mt-3 flex flex-col gap-3">
              {members.map((concept) => {
                const outgoing = RELATIONSHIPS.filter(
                  (relationship) => relationship.from === concept.id,
                );
                const state = stateOf(concept.id);

                return (
                  <li
                    key={concept.id}
                    className={`rounded-xl border bg-surface p-4 ${
                      selectedId === concept.id
                        ? "border-accent"
                        : "border-border-subtle"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelect(concept.id)}
                        className="min-h-11 text-left text-base font-semibold text-accent underline"
                      >
                        {concept.label}
                      </button>
                      <span
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium ${STATE_CLASS[state]}`}
                      >
                        {STATE_LABEL[state]}
                      </span>
                    </div>

                    <p className="mt-2 text-sm text-ink-muted">
                      {concept.definition}
                    </p>

                    {outgoing.length > 0 ? (
                      <ul className="mt-2 flex flex-col gap-1 text-sm text-ink-subtle">
                        {outgoing.map((relationship) => (
                          <li key={`${relationship.label}-${relationship.to}`}>
                            {concept.label} <em>{relationship.label}</em>{" "}
                            {labelOf(relationship.to)}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/**
 * The concept detail panel.
 *
 * A full-width panel below the map on small screens; a card on large ones. It is
 * focusable and labelled, so activating a node moves a keyboard user into the
 * content rather than leaving them stranded on the canvas.
 */
function ConceptPanel({
  id,
  ref,
  concept,
  stateOf,
  labTitles,
  onFollow,
  onClose,
}: {
  id: string;
  ref: React.RefObject<HTMLDivElement | null>;
  concept: Concept | null;
  stateOf: (id: string) => ConceptState;
  labTitles: Record<string, string>;
  /** Opening a related concept FROM the panel is following a connection. */
  onFollow: (id: string) => void;
  onClose: () => void;
}) {
  if (!concept) {
    return (
      <div
        id={id}
        ref={ref}
        tabIndex={-1}
        role="region"
        aria-label="Concept details"
        className="rounded-xl border border-dashed border-border-strong p-5 text-ink-muted"
        data-testid="concept-panel"
      >
        Choose a concept to see what it means, why it matters, and which lab
        practises it.
      </div>
    );
  }

  const state = stateOf(concept.id);
  const outgoing = RELATIONSHIPS.filter((r) => r.from === concept.id);
  const incoming = RELATIONSHIPS.filter((r) => r.to === concept.id);
  const labelOf = (conceptId: string) =>
    CONCEPTS.find((candidate) => candidate.id === conceptId)?.label ?? conceptId;

  return (
    <div
      id={id}
      ref={ref}
      tabIndex={-1}
      role="region"
      aria-label={`${concept.label} details`}
      className="rounded-xl border border-border-strong bg-surface p-5 sm:p-6"
      data-testid="concept-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="tabular-figure text-xs uppercase tracking-[0.18em] text-ink-subtle">
            {CLUSTER_LABEL[concept.cluster]}
          </p>
          <h3 className="mt-1 text-xl font-semibold text-ink">{concept.label}</h3>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-1 text-xs font-medium ${STATE_CLASS[state]}`}
            data-testid="concept-state"
          >
            {STATE_LABEL[state]}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-lg border border-border-strong px-3 text-sm text-ink hover:bg-surface-sunken"
          >
            Close
          </button>
        </div>
      </div>

      <dl className="mt-4 flex flex-col gap-3">
        <div>
          <dt className="text-sm font-medium text-ink">What it means</dt>
          <dd className="text-ink-muted">{concept.definition}</dd>
        </div>
        <div>
          <dt className="text-sm font-medium text-ink">Why it matters</dt>
          <dd className="text-ink-muted">{concept.whyItMatters}</dd>
        </div>
        <div>
          <dt className="text-sm font-medium text-ink">For example</dt>
          <dd className="text-ink-muted">{concept.example}</dd>
        </div>
      </dl>

      {outgoing.length + incoming.length > 0 ? (
        <div className="mt-4">
          <h4 className="text-sm font-medium text-ink">How it connects</h4>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {outgoing.map((relationship) => (
              <li key={`out-${relationship.label}-${relationship.to}`}>
                <span className="text-ink-muted">
                  {concept.label} <em>{relationship.label}</em>{" "}
                </span>
                <button
                  type="button"
                  onClick={() => onFollow(relationship.to)}
                  className="text-accent underline"
                  data-testid="follow-relationship"
                >
                  {labelOf(relationship.to)}
                </button>
              </li>
            ))}
            {incoming.map((relationship) => (
              <li key={`in-${relationship.label}-${relationship.from}`}>
                <button
                  type="button"
                  onClick={() => onFollow(relationship.from)}
                  className="text-accent underline"
                  data-testid="follow-relationship"
                >
                  {labelOf(relationship.from)}
                </button>
                <span className="text-ink-muted">
                  {" "}
                  <em>{relationship.label}</em> {concept.label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {concept.labSlug ? (
        <p className="mt-5">
          <Link
            href={`/labs/${concept.labSlug}`}
            className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 font-medium text-accent-on hover:bg-accent-hover"
            data-testid="concept-cta"
          >
            {state === "practiced" ? "Continue" : "Practise this concept"}:{" "}
            {labTitles[concept.labSlug] ?? "Open lab"}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
