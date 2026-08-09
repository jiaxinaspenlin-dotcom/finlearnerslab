import { CONCEPTS, CONCEPT_CLUSTERS, RELATIONSHIPS } from "@/content/finance-brain";

/**
 * Deterministic graph layout.
 *
 * The requirement is a knowledge-graph feel that stays STABLE — a learner who
 * returns should recognise the shape they saw last time. That rules out a live
 * physics simulation seeded with randomness, which rearranges on every visit and
 * jitters indefinitely.
 *
 * So the force simulation runs ONCE, here, at module load: a fixed number of
 * iterations, from a fixed starting arrangement, with a seeded pseudo-random
 * generator. The result is a constant set of coordinates — identical on the
 * server and the client, identical between visits, with no animation to suppress
 * under `prefers-reduced-motion` because nothing moves after render.
 *
 * `Math.random` is never used.
 */

export interface LayoutNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export const VIEWBOX = { width: 900, height: 620 } as const;

/** Mulberry32 — small, fast, and deterministic from an integer seed. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Runs the simulation and returns fixed positions.
 *
 * Clusters are seeded around their own anchor points, so related concepts start
 * near each other and the final layout reads as four recognisable neighbourhoods
 * rather than one undifferentiated cloud.
 */
function computeLayout(): readonly LayoutNode[] {
  const random = seededRandom(20260809);

  const clusterAnchors: Record<string, { x: number; y: number }> = {
    "money-management": { x: VIEWBOX.width * 0.26, y: VIEWBOX.height * 0.28 },
    resilience: { x: VIEWBOX.width * 0.7, y: VIEWBOX.height * 0.24 },
    borrowing: { x: VIEWBOX.width * 0.74, y: VIEWBOX.height * 0.72 },
    growth: { x: VIEWBOX.width * 0.24, y: VIEWBOX.height * 0.74 },
  };

  const nodes = CONCEPTS.map((concept) => {
    const anchor = clusterAnchors[concept.cluster] ?? {
      x: VIEWBOX.width / 2,
      y: VIEWBOX.height / 2,
    };
    return {
      id: concept.id,
      cluster: concept.cluster,
      // Deterministic jitter around the cluster anchor.
      x: anchor.x + (random() - 0.5) * 190,
      y: anchor.y + (random() - 0.5) * 190,
    };
  });

  const byId = new Map(nodes.map((node) => [node.id, node]));

  const ITERATIONS = 420;
  const IDEAL_EDGE_LENGTH = 118;
  const REPULSION = 5200;
  const CLUSTER_PULL = 0.012;

  for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
    // Cooling: large early moves, small late ones, so the layout settles.
    const cooling = 1 - iteration / ITERATIONS;

    // Repulsion between every pair, so labels do not overlap.
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let distanceSquared = dx * dx + dy * dy;

        if (distanceSquared < 0.01) {
          // Deterministic nudge for coincident nodes.
          dx = (i - j) * 0.1;
          dy = (j - i) * 0.1;
          distanceSquared = dx * dx + dy * dy;
        }

        const distance = Math.sqrt(distanceSquared);
        const force = (REPULSION / distanceSquared) * cooling;
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;

        a.x += fx;
        a.y += fy;
        b.x -= fx;
        b.y -= fy;
      }
    }

    // Attraction along edges.
    for (const relationship of RELATIONSHIPS) {
      const a = byId.get(relationship.from);
      const b = byId.get(relationship.to);
      if (!a || !b) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.max(Math.sqrt(dx * dx + dy * dy), 0.01);
      const force = ((distance - IDEAL_EDGE_LENGTH) / distance) * 0.045 * cooling;

      a.x += dx * force;
      a.y += dy * force;
      b.x -= dx * force;
      b.y -= dy * force;
    }

    // Gentle pull toward the cluster anchor, keeping neighbourhoods legible.
    for (const node of nodes) {
      const anchor = clusterAnchors[node.cluster];
      if (!anchor) continue;
      node.x += (anchor.x - node.x) * CLUSTER_PULL * cooling;
      node.y += (anchor.y - node.y) * CLUSTER_PULL * cooling;
    }

    // Keep everything inside the viewBox, with room for labels.
    for (const node of nodes) {
      node.x = Math.min(Math.max(node.x, 70), VIEWBOX.width - 70);
      node.y = Math.min(Math.max(node.y, 40), VIEWBOX.height - 40);
    }
  }

  return nodes.map((node) => ({
    id: node.id,
    // Rounded, so server and client render byte-identical markup.
    x: Math.round(node.x * 100) / 100,
    y: Math.round(node.y * 100) / 100,
  }));
}

/** Fixed positions, computed once. */
export const LAYOUT: readonly LayoutNode[] = computeLayout();

export const LAYOUT_BY_ID: ReadonlyMap<string, LayoutNode> = new Map(
  LAYOUT.map((node) => [node.id, node]),
);

export const CLUSTER_LABEL: Record<string, string> = Object.fromEntries(
  CONCEPT_CLUSTERS.map((cluster) => [cluster.key, cluster.label]),
);
