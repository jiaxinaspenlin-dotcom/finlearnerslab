import type { Metadata } from "next";
import Link from "next/link";

import {
  Disclaimer,
  Eyebrow,
  SignInWithLudwitt,
} from "@/components/ui/primitives";
import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";
import { env } from "@/lib/env";

/**
 * Shown when a launch could not be verified, or when an unauthenticated visitor
 * reaches a learning page.
 *
 * Deliberately uninformative about WHY. The learner is told what to do; they are
 * not told whether the token was missing, expired, malformed, signed with the
 * wrong secret, or issued for a different app. That distinction is useful to
 * someone probing the endpoint and useless to a learner.
 *
 * The reason code is logged server-side.
 */

export const metadata: Metadata = {
  title: "Launch FinLearnersLab from Ludwitt/Hult",
  robots: { index: false, follow: false },
};

export default function LaunchErrorPage() {
  const launcherUrl = env.ludwitt.launcherUrl;

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-5 py-16 sm:px-6">
      <div className="rounded-xl border border-border-subtle bg-surface p-6 sm:p-8">
        <Eyebrow>FinLearnersLab</Eyebrow>

        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Sign in to continue
        </h1>

        <p className="mt-4 text-ink-muted">
          FinLearnersLab saves your progress against your Ludwitt account, so the
          labs open once you are signed in.
        </p>

        <p className="mt-3 text-ink-muted">
          If you arrived from a link you saved earlier, or you have been away for
          a while, signing in again picks up exactly where you left off.
        </p>

        <p className="mt-6">
          <SignInWithLudwitt />
        </p>

        {launcherUrl ? (
          <p className="mt-6">
            <a
              className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 font-medium text-accent-on hover:bg-accent-hover"
              href={launcherUrl}
            >
              Go to Ludwitt/Hult
            </a>
          </p>
        ) : null}

        <p className="mt-6">
          <Link href="/" className="text-sm text-accent underline">
            Read about FinLearnersLab
          </Link>
        </p>
      </div>

      <Disclaimer text={EDUCATIONAL_DISCLAIMER} variant="footer" />
    </main>
  );
}
