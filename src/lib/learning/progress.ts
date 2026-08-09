import "server-only";

import { PUBLISHED_LABS, requiredScenarioSlugs } from "@/content/labs";
import { prisma } from "@/lib/db";

/**
 * A learner's own progress.
 *
 * Every query here is scoped to a single `userId` resolved from the session
 * cookie. There is deliberately no cross-learner query, no ranking, no score, and
 * no cohort comparison anywhere in this module — progress describes one person's
 * completion and nothing else.
 */

export type LabStatus = "not_started" | "in_progress" | "completed";

export interface LabProgressSummary {
  readonly slug: string;
  readonly title: string;
  readonly shortDescription: string;
  readonly order: number;
  readonly status: LabStatus;
  readonly startedAt: Date | null;
  readonly completedAt: Date | null;
  /** Distinct required scenarios this learner has submitted at least once. */
  readonly requiredScenariosAttempted: number;
  readonly requiredScenariosTotal: number;
  readonly totalAttempts: number;
  readonly hasReflection: boolean;
  readonly currentScenarioSlug: string | null;
}

export interface RecentActivityEntry {
  readonly activityType: string;
  readonly labSlug: string | null;
  readonly scenarioSlug: string | null;
  readonly createdAt: Date;
}

export interface LearnerProgress {
  readonly labs: readonly LabProgressSummary[];
  readonly totals: {
    readonly available: number;
    readonly started: number;
    readonly completed: number;
    /** This learner's own completion, 0–100. Never compared with anyone else. */
    readonly completionPercent: number;
    readonly scenariosAttempted: number;
  };
  /** The lab to continue: the earliest started-but-unfinished one. */
  readonly currentLabSlug: string | null;
  readonly recentActivity: readonly RecentActivityEntry[];
}

const RECENT_ACTIVITY_LIMIT = 12;

export async function getLearnerProgress(
  userId: string,
): Promise<LearnerProgress> {
  const [progressRows, labRows, attempts, reflections, activity] =
    await Promise.all([
      prisma.labProgress.findMany({
        where: { userId },
        select: {
          labId: true,
          startedAt: true,
          completedAt: true,
          currentScenario: { select: { slug: true } },
        },
      }),
      prisma.lab.findMany({
        select: {
          id: true,
          slug: true,
          scenarios: { select: { id: true, slug: true } },
        },
      }),
      prisma.attempt.findMany({
        where: { userId },
        select: { scenarioId: true },
      }),
      prisma.reflection.findMany({
        where: { userId },
        select: { labId: true },
      }),
      prisma.internalActivity.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: RECENT_ACTIVITY_LIMIT,
        select: { activityType: true, metadata: true, createdAt: true },
      }),
    ]);

  const labRowBySlug = new Map(labRows.map((row) => [row.slug, row]));
  const progressByLabId = new Map(progressRows.map((row) => [row.labId, row]));
  const reflectedLabIds = new Set(reflections.map((row) => row.labId));

  const attemptCountByScenarioId = new Map<string, number>();
  for (const attempt of attempts) {
    attemptCountByScenarioId.set(
      attempt.scenarioId,
      (attemptCountByScenarioId.get(attempt.scenarioId) ?? 0) + 1,
    );
  }

  const labs: LabProgressSummary[] = PUBLISHED_LABS.map((lab) => {
    const row = labRowBySlug.get(lab.slug);
    const progress = row ? progressByLabId.get(row.id) : undefined;

    const requiredSlugs = new Set(requiredScenarioSlugs(lab));
    const scenarioRows = row?.scenarios ?? [];

    const requiredScenariosAttempted = scenarioRows.filter(
      (scenario) =>
        requiredSlugs.has(scenario.slug) &&
        (attemptCountByScenarioId.get(scenario.id) ?? 0) > 0,
    ).length;

    const totalAttempts = scenarioRows.reduce(
      (sum, scenario) => sum + (attemptCountByScenarioId.get(scenario.id) ?? 0),
      0,
    );

    const status: LabStatus = progress?.completedAt
      ? "completed"
      : progress
        ? "in_progress"
        : "not_started";

    return {
      slug: lab.slug,
      title: lab.title,
      shortDescription: lab.shortDescription,
      order: lab.order,
      status,
      startedAt: progress?.startedAt ?? null,
      completedAt: progress?.completedAt ?? null,
      requiredScenariosAttempted,
      requiredScenariosTotal: requiredSlugs.size,
      totalAttempts,
      hasReflection: row ? reflectedLabIds.has(row.id) : false,
      currentScenarioSlug: progress?.currentScenario?.slug ?? null,
    };
  });

  const completed = labs.filter((lab) => lab.status === "completed").length;
  const started = labs.filter((lab) => lab.status !== "not_started").length;
  const available = labs.length;

  const currentLab =
    labs.find((lab) => lab.status === "in_progress") ??
    labs.find((lab) => lab.status === "not_started") ??
    null;

  return {
    labs,
    totals: {
      available,
      started,
      completed,
      completionPercent:
        available === 0 ? 0 : Math.round((completed / available) * 100),
      scenariosAttempted: attempts.length,
    },
    currentLabSlug: currentLab?.slug ?? null,
    recentActivity: activity.map((entry) => {
      const metadata = (entry.metadata ?? {}) as Record<string, unknown>;
      return {
        activityType: entry.activityType,
        labSlug: typeof metadata["lab_id"] === "string" ? metadata["lab_id"] : null,
        scenarioSlug:
          typeof metadata["scenario_id"] === "string"
            ? metadata["scenario_id"]
            : null,
        createdAt: entry.createdAt,
      };
    }),
  };
}
