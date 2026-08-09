import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SandboxBadge } from "@/components/SandboxBadge";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";
import { getCurrentSession } from "@/lib/session/session";

/**
 * Placeholder learner landing page.
 *
 * Stage 2C and 3 replace this with the real lab index. It exists now so the
 * launch flow has a verified destination, and so the end-to-end test can prove a
 * session was genuinely established server-side rather than merely that a cookie
 * was set.
 */

export const metadata: Metadata = {
  title: "Labs",
  robots: { index: false, follow: false },
};

/** Session state is per-request; nothing here may be cached or prerendered. */
export const dynamic = "force-dynamic";

export default async function LabsPage() {
  const session = await getCurrentSession();

  if (!session) {
    // No valid session — every rejection path leads to the same safe message.
    redirect("/launch/error");
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-16">
      <header className="flex flex-col items-start gap-3">
        <SandboxBadge />
        <h1 className="text-3xl font-semibold tracking-tight text-ink">
          Your labs
        </h1>
        <p className="text-ink-muted">
          Signed in from Ludwitt/Hult as{" "}
          <span className="font-medium text-ink">{session.email}</span>.
        </p>
      </header>

      <section
        aria-labelledby="session-heading"
        className="rounded-lg border border-border-subtle bg-surface p-6"
      >
        <h2 id="session-heading" className="text-lg font-semibold text-ink">
          Learning session active
        </h2>
        <p className="mt-2 text-ink-muted">
          Your session is established and your progress will be recorded. The four
          learning labs are added in the next stage.
        </p>
        <p
          className="finlab-figure mt-4 text-xs text-ink-subtle"
          data-testid="session-id"
        >
          Session {session.sessionId}
        </p>
      </section>

      <footer className="mt-auto border-t border-border-subtle pt-6">
        <p className="text-sm text-ink-subtle">{EDUCATIONAL_DISCLAIMER}</p>
      </footer>
    </main>
  );
}
