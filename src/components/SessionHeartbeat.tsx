"use client";

import { useEffect } from "react";

/**
 * Session heartbeat.
 *
 * Pings FinLearnersLab's OWN endpoint every 60 seconds while a learning session is
 * genuinely active. The server resolves the session from the cookie and sends the
 * Ludwitt `session_heartbeat` — the browser never learns the app id, never holds
 * the API key, and never names an event.
 *
 * Mounted only inside the authenticated learning area. The marketing homepage
 * being left open in a tab is not a learning session and must not beat.
 *
 * Stopping conditions, all of them deliberate:
 *
 *  * the tab is hidden — a backgrounded tab is not an active session;
 *  * the server refuses (401/403) — the session is invalid, revoked, or expired;
 *  * the component unmounts — the learner left the learning area;
 *  * the absolute cap elapses — an abandoned tab left open overnight would
 *    otherwise report hours of "activity" that never happened.
 *
 * A module-level registry prevents duplicate timers if the component is mounted
 * twice (React strict-mode double-effects, or two subtrees rendering it).
 */

/** How often to beat while active. */
const HEARTBEAT_INTERVAL_MS = 60_000;

/**
 * Absolute cap on one continuous run of heartbeats: 90 minutes.
 *
 * Generous enough for a real sitting, short enough that a forgotten tab stops
 * claiming activity. Genuine interaction resets it.
 */
const ABSOLUTE_CAP_MS = 90 * 60 * 1000;

/** Only one heartbeat may run per document, regardless of how many mount. */
let activeOwner: symbol | null = null;

export function SessionHeartbeat() {
  useEffect(() => {
    const owner = Symbol("finlearnerslab-heartbeat");

    // A second mount observes that one is already running and does nothing.
    if (activeOwner !== null) return;
    activeOwner = owner;

    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    let startedAt = Date.now();

    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };

    const beat = async () => {
      if (stopped) return;

      // Never beat for a hidden tab.
      if (document.visibilityState !== "visible") {
        stop();
        return;
      }

      if (Date.now() - startedAt > ABSOLUTE_CAP_MS) {
        stopped = true;
        stop();
        return;
      }

      try {
        const response = await fetch("/api/session/heartbeat", {
          method: "POST",
          // No body: there is nothing for the browser to assert.
          headers: { "Content-Type": "application/json" },
          keepalive: true,
        });

        // An invalid, revoked, or expired session stops the heartbeat for good.
        if (response.status === 401 || response.status === 403) {
          stopped = true;
          stop();
        }
      } catch {
        // A transient network failure is not a reason to stop the session; the
        // next tick tries again. Nothing is surfaced to the learner.
      }
    };

    const start = () => {
      if (stopped || timer !== null) return;
      if (document.visibilityState !== "visible") return;
      timer = setInterval(() => void beat(), HEARTBEAT_INTERVAL_MS);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        // Becoming active again is genuine activity, so the cap restarts.
        startedAt = Date.now();
        start();
      } else {
        stop();
      }
    };

    const onInteraction = () => {
      startedAt = Date.now();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pointerdown", onInteraction, { passive: true });
    window.addEventListener("keydown", onInteraction, { passive: true });

    start();

    return () => {
      stopped = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pointerdown", onInteraction);
      window.removeEventListener("keydown", onInteraction);
      if (activeOwner === owner) activeOwner = null;
    };
  }, []);

  return null;
}
