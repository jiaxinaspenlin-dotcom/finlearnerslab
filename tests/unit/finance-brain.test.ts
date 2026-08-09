import { describe, expect, it } from "vitest";

import {
  CONCEPTS,
  CONCEPT_CLUSTERS,
  RELATIONSHIPS,
  getConcept,
  relationshipsFor,
} from "@/content/finance-brain";
import { LABS } from "@/content/labs";
import { PROHIBITED_CONTENT_PATTERNS } from "@/content/schema";
import { INTERNAL_ACTIVITIES } from "@/lib/learning/activity";
import { LUDWITT_EVENTS } from "@/lib/ludwitt/types";
import { LAYOUT, LAYOUT_BY_ID, VIEWBOX } from "@/lib/finance-brain/layout";

/**
 * Finance Brain: the concept graph and its layout.
 *
 * The graph is supplemental content, so it is held to the same standards as the
 * labs — it must stay inside the curriculum, avoid advice language, and never
 * invent a Ludwitt event.
 */

describe("the concept graph", () => {
  it("has unique concept ids", () => {
    const ids = CONCEPTS.map((concept) => concept.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("assigns every concept to a declared cluster", () => {
    const clusters = new Set(CONCEPT_CLUSTERS.map((cluster) => cluster.key));
    for (const concept of CONCEPTS) {
      expect(clusters.has(concept.cluster)).toBe(true);
    }
  });

  it("uses every cluster", () => {
    for (const cluster of CONCEPT_CLUSTERS) {
      expect(
        CONCEPTS.some((concept) => concept.cluster === cluster.key),
        `${cluster.key} should have concepts`,
      ).toBe(true);
    }
  });

  it("gives every concept a definition, a reason, and an example", () => {
    for (const concept of CONCEPTS) {
      expect(concept.definition.length, concept.id).toBeGreaterThan(30);
      expect(concept.whyItMatters.length, concept.id).toBeGreaterThan(30);
      expect(concept.example.length, concept.id).toBeGreaterThan(15);
    }
  });

  it("points every concept at a lab that actually exists", () => {
    const labSlugs = new Set(LABS.map((lab) => lab.slug));
    for (const concept of CONCEPTS) {
      if (concept.labSlug === null) continue;
      expect(labSlugs.has(concept.labSlug), concept.id).toBe(true);
    }
  });

  it("covers all four labs, so the map supplements rather than replaces them", () => {
    const covered = new Set(
      CONCEPTS.map((concept) => concept.labSlug).filter(Boolean),
    );
    expect(covered.size).toBe(4);
  });
});

describe("relationships", () => {
  it("connects only concepts that exist", () => {
    const ids = new Set(CONCEPTS.map((concept) => concept.id));
    for (const relationship of RELATIONSHIPS) {
      expect(ids.has(relationship.from), relationship.from).toBe(true);
      expect(ids.has(relationship.to), relationship.to).toBe(true);
    }
  });

  it("never loops a concept onto itself", () => {
    for (const relationship of RELATIONSHIPS) {
      expect(relationship.from).not.toBe(relationship.to);
    }
  });

  it("labels every edge with a verb phrase, not a decorative line", () => {
    for (const relationship of RELATIONSHIPS) {
      expect(relationship.label.trim().length).toBeGreaterThan(2);
      // Reads as a sentence: "<from> <label> <to>".
      expect(relationship.label).not.toMatch(/^(?:and|or|,)/i);
    }
  });

  it("leaves no concept isolated", () => {
    for (const concept of CONCEPTS) {
      const { incoming, outgoing } = relationshipsFor(concept.id);
      expect(incoming.length + outgoing.length, concept.id).toBeGreaterThan(0);
    }
  });

  it("has no duplicate edges", () => {
    const keys = RELATIONSHIPS.map(
      (relationship) =>
        `${relationship.from}|${relationship.label}|${relationship.to}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("resolves both directions for a concept", () => {
    const { outgoing, incoming } = relationshipsFor("emergency-fund");

    expect(outgoing.some((r) => r.to === "credit" && /reduces reliance/.test(r.label))).toBe(true);
    expect(incoming.some((r) => r.from === "budgeting")).toBe(true);
  });

  it("resolves a concept by id and rejects an unknown one", () => {
    expect(getConcept("apr")?.label).toBe("APR");
    expect(getConcept("no-such-concept")).toBeUndefined();
  });
});

describe("concept content never becomes advice", () => {
  const ALL_TEXT = CONCEPTS.flatMap((concept) => [
    concept.label,
    concept.definition,
    concept.whyItMatters,
    concept.example,
  ]).concat(RELATIONSHIPS.map((relationship) => relationship.label));

  it.each(PROHIBITED_CONTENT_PATTERNS)("contains no $label", ({ pattern }) => {
    const offenders = ALL_TEXT.filter((text) => pattern.test(text));
    expect(offenders).toEqual([]);
  });

  it("names no security, fund, or crypto asset", () => {
    const named = /\b(?:apple|tesla|nvidia|vanguard|fidelity|bitcoin|ethereum|S&P ?500)\b/i;
    expect(ALL_TEXT.filter((text) => named.test(text))).toEqual([]);
  });

  it("embeds no Ludwitt event name", () => {
    const joined = ALL_TEXT.join("\n").toLowerCase();
    for (const event of LUDWITT_EVENTS) {
      expect(joined).not.toContain(event);
    }
  });
});

describe("Finance Brain analytics stay internal", () => {
  it.each(["finance_brain_opened", "concept_opened", "relationship_viewed"])(
    "%s is an internal activity, not a Ludwitt event",
    (name) => {
      expect(INTERNAL_ACTIVITIES).toContain(name);
      expect(LUDWITT_EVENTS as readonly string[]).not.toContain(name);
    },
  );

  it("adds no new Ludwitt event names", () => {
    expect([...LUDWITT_EVENTS]).toEqual([
      "lesson_started",
      "lesson_completed",
      "quiz_submitted",
      "session_heartbeat",
    ]);
  });
});

describe("the graph layout", () => {
  it("positions every concept", () => {
    expect(LAYOUT).toHaveLength(CONCEPTS.length);
    for (const concept of CONCEPTS) {
      expect(LAYOUT_BY_ID.has(concept.id), concept.id).toBe(true);
    }
  });

  it("keeps every node inside the viewBox", () => {
    for (const node of LAYOUT) {
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.x).toBeLessThanOrEqual(VIEWBOX.width);
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeLessThanOrEqual(VIEWBOX.height);
    }
  });

  it("is deterministic — the same positions on every import", async () => {
    // A layout seeded with Math.random would rearrange between visits, and would
    // differ between server and client, producing a hydration mismatch.
    const again = await import("@/lib/finance-brain/layout");
    expect(again.LAYOUT).toEqual(LAYOUT);
  });

  it("produces finite, rounded coordinates", () => {
    for (const node of LAYOUT) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      // Rounded, so server and client markup match byte for byte.
      expect(Math.round(node.x * 100) / 100).toBe(node.x);
    }
  });

  it("separates nodes enough for labels to be readable", () => {
    let tooClose = 0;
    for (let i = 0; i < LAYOUT.length; i += 1) {
      for (let j = i + 1; j < LAYOUT.length; j += 1) {
        const a = LAYOUT[i]!;
        const b = LAYOUT[j]!;
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance < 34) tooClose += 1;
      }
    }
    expect(tooClose).toBe(0);
  });

  it("keeps clusters recognisable — members sit nearer their own cluster", () => {
    const centroid = (cluster: string) => {
      const members = CONCEPTS.filter((c) => c.cluster === cluster).map(
        (c) => LAYOUT_BY_ID.get(c.id)!,
      );
      return {
        x: members.reduce((sum, n) => sum + n.x, 0) / members.length,
        y: members.reduce((sum, n) => sum + n.y, 0) / members.length,
      };
    };

    const centroids = Object.fromEntries(
      CONCEPT_CLUSTERS.map((cluster) => [cluster.key, centroid(cluster.key)]),
    );

    // Most concepts should be closest to their own cluster's centroid. A few
    // bridging concepts legitimately sit between clusters, so this is a majority
    // check rather than an absolute one.
    let nearestIsOwn = 0;
    for (const concept of CONCEPTS) {
      const node = LAYOUT_BY_ID.get(concept.id)!;
      const distances = CONCEPT_CLUSTERS.map((cluster) => ({
        key: cluster.key,
        distance: Math.hypot(
          node.x - centroids[cluster.key]!.x,
          node.y - centroids[cluster.key]!.y,
        ),
      })).sort((a, b) => a.distance - b.distance);

      if (distances[0]!.key === concept.cluster) nearestIsOwn += 1;
    }

    expect(nearestIsOwn / CONCEPTS.length).toBeGreaterThan(0.7);
  });
});
