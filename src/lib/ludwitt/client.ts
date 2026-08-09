import "server-only";

import { prisma } from "@/lib/db";
import { env } from "@/lib/env";

import {
  postLudwittEvent,
  type LudwittTransportConfig,
} from "./transport";
import {
  ludwittEventPayloadSchema,
  type LudwittEvent,
  type LudwittEventPayload,
} from "./types";

/**
 * The one and only way FinLearnersLab sends a learning event to Ludwitt/Hult.
 *
 * `import "server-only"` makes importing this from a Client Component a BUILD
 * ERROR, which is what keeps `LUDWITT_API_KEY` out of the browser bundle
 * structurally rather than by convention. The browser never calls Ludwitt; it
 * calls a FinLearnersLab route handler, which calls this.
 *
 * Every send writes a `LudwittEventRecord` — that table is the integration
 * evidence for the Week 4 merge bar.
 */

export interface SendLudwittEventInput {
  readonly event: LudwittEvent;
  /** The learner's Ludwitt UUID — the JWT `sub`. Resolved server-side. */
  readonly userId: string;
  /** The current FinLearnersLab learning session UUID. Resolved server-side. */
  readonly sessionId: string;
  readonly metadata?: Record<string, unknown>;
}

export interface SendLudwittEventResult {
  readonly recordId: string;
  readonly delivered: boolean;
  readonly attemptCount: number;
  readonly lastHttpStatus: number | undefined;
}

/**
 * Thrown when the caller asked for something the platform contract does not
 * allow — an unsupported event name, or a non-UUID identifier.
 *
 * This is a programming error, not a runtime condition: event names originate in
 * FinLearnersLab's own server code and are never taken from the browser. It throws
 * (rather than returning a failure) so a mistake surfaces loudly in tests instead
 * of being quietly recorded as a delivery failure.
 */
export class LudwittEventContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LudwittEventContractError";
  }
}

/** Test/tuning seam. Production callers pass nothing. */
export type SendLudwittEventOptions = Pick<
  LudwittTransportConfig,
  "retryDelaysMs" | "timeoutMs" | "fetchImpl"
>;

export async function sendLudwittEvent(
  input: SendLudwittEventInput,
  options: SendLudwittEventOptions = {},
): Promise<SendLudwittEventResult> {
  // 1. Validate against the platform contract BEFORE touching the database or
  //    the network. An unsupported event never becomes a record and never
  //    becomes a request.
  const payload = buildPayload(input);

  // 2. Record the intent first, so an event that dies mid-flight still leaves
  //    evidence that it was attempted.
  const record = await prisma.ludwittEventRecord.create({
    data: {
      learningSessionId: input.sessionId,
      eventType: input.event,
      // Only what we actually sent. Never credentials, headers, or tokens.
      metadata: (payload.metadata ?? {}) as never,
      deliveryStatus: "PENDING",
      attemptCount: 0,
    },
    select: { id: true },
  });

  // 3. Attempt delivery. This never throws — a platform outage must not break
  //    the learner's flow.
  const result = await postLudwittEvent(payload, {
    apiBase: env.ludwitt.apiBase,
    appId: env.ludwitt.appId,
    apiKey: env.ludwitt.apiKey,
    ...options,
  });

  // 4. Record the outcome.
  await prisma.ludwittEventRecord.update({
    where: { id: record.id },
    data: {
      deliveryStatus: result.delivered ? "DELIVERED" : "FAILED",
      attemptCount: result.attemptCount,
      lastHttpStatus: result.lastHttpStatus ?? null,
      deliveredAt: result.delivered ? new Date() : null,
    },
  });

  if (!result.delivered) {
    // Reason code and status only — never the URL with its app id, never the
    // Authorization header, never the response body.
    console.warn(
      `[ludwitt] event delivery failed event=${payload.event} ` +
        `reason=${result.failureReason ?? "UNKNOWN"} ` +
        `status=${result.lastHttpStatus ?? "none"} attempts=${result.attemptCount}`,
    );
  }

  return {
    recordId: record.id,
    delivered: result.delivered,
    attemptCount: result.attemptCount,
    lastHttpStatus: result.lastHttpStatus,
  };
}

function buildPayload(input: SendLudwittEventInput): LudwittEventPayload {
  const parsed = ludwittEventPayloadSchema.safeParse({
    event: input.event,
    user_id: input.userId,
    session_id: input.sessionId,
    ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
  });

  if (!parsed.success) {
    // Field names only. Values here include learner identifiers.
    const fields = parsed.error.issues
      .map((issue) => issue.path.join("."))
      .join(", ");
    throw new LudwittEventContractError(
      `Refusing to send an event that violates the Ludwitt contract (${fields})`,
    );
  }

  return parsed.data;
}
