import type { Metadata } from "next";

import { env } from "@/lib/env";

/**
 * Shown when a launch could not be verified.
 *
 * Deliberately uninformative. The learner is told what to do; they are not told
 * whether the token was missing, expired, malformed, signed with the wrong
 * secret, or issued for a different app. That distinction is useful to an
 * attacker probing the endpoint and useless to a learner.
 *
 * The reason code is logged server-side.
 */

export const metadata: Metadata = {
  title: "Launch FinLab from Ludwitt/Hult",
  robots: { index: false, follow: false },
};

export default function LaunchErrorPage() {
  const launcherUrl = env.ludwitt.launcherUrl;

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <div className="rounded-lg border border-border-subtle bg-surface p-8">
        <p className="finlab-figure text-xs uppercase tracking-[0.2em] text-ink-subtle">
          FinLab
        </p>

        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink">
          Launch FinLab from Ludwitt/Hult.
        </h1>

        <p className="mt-4 text-ink-muted">
          FinLab opens from your Ludwitt/Hult course so your learning progress is
          recorded against your account. Please start it from there.
        </p>

        {launcherUrl ? (
          <p className="mt-6">
            <a
              className="inline-flex items-center rounded-md bg-accent px-4 py-2 font-medium text-accent-on hover:bg-accent-hover"
              href={launcherUrl}
            >
              Go to Ludwitt/Hult
            </a>
          </p>
        ) : null}
      </div>
    </main>
  );
}
