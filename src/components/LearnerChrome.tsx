import Link from "next/link";

import { SessionHeartbeat } from "@/components/SessionHeartbeat";
import { env } from "@/lib/env";

/**
 * The frame around every authenticated learning page.
 *
 * It carries the one thing that must not appear on the marketing site: the
 * heartbeat. A session only beats while a learner is inside the learning area.
 *
 * The sandbox indicator lives here too, so it appears on every learning surface
 * and nowhere else.
 */

const NAV = [
  { href: "/labs", label: "Labs" },
  { href: "/finance-brain", label: "Finance Brain" },
  { href: "/progress", label: "Progress" },
] as const;

export function LearnerChrome({
  children,
  current,
}: {
  children: React.ReactNode;
  current: "labs" | "finance-brain" | "progress";
}) {
  return (
    <>
      <SessionHeartbeat />

      <header className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4 sm:px-6">
          <Link href="/labs" className="flex items-baseline gap-2">
            <span className="text-lg font-semibold tracking-tight text-ink">
              FinLearnersLab
            </span>
            <span className="hidden text-sm text-ink-subtle sm:inline">
              Financial experiments for real life.
            </span>
          </Link>

          <nav aria-label="Learning" className="ml-auto">
            <ul className="flex items-center gap-1">
              {NAV.map((item) => {
                const active = `/${current}` === item.href;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium ${
                        active
                          ? "bg-accent-wash text-accent"
                          : "text-ink-muted hover:bg-surface-sunken hover:text-ink"
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <SandboxIndicator />

          {/*
            A POST, not a link: signing out revokes a token and a session, and a
            GET that changes state can be triggered by a prefetch or an image tag.
          */}
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink"
              data-testid="sign-out"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      {children}
    </>
  );
}

/**
 * Visible marker that this deployment talks to the Ludwitt SANDBOX.
 *
 * Renders nothing in production. Small but unmissable, and it shows no
 * credential, no app id, and no endpoint — only which environment is in play.
 */
export function SandboxIndicator() {
  if (env.ludwitt.environment !== "sandbox") return null;

  return (
    <p
      className="inline-flex items-center gap-1.5 rounded-full border border-caution bg-caution-wash px-2.5 py-1 text-xs font-medium text-caution"
      data-testid="sandbox-badge"
      title="This build talks to the Ludwitt sandbox, not production."
    >
      <span aria-hidden="true">●</span>
      Ludwitt Sandbox
    </p>
  );
}
