import type { ReactNode } from "react";

import type { ObservationTone } from "@/content/types";

/**
 * FinLearnersLab's visual primitives.
 *
 * A small, deliberate set: a modern financial laboratory reads as an analytical
 * workbench — editorial type, quiet surfaces, restrained motion — not as a bank
 * dashboard or a trading terminal. Everything here is a Server Component; nothing
 * ships JavaScript for presentation.
 *
 * Tone is never carried by colour alone. Every toned element also states its
 * meaning in words.
 */

export function Card({
  children,
  className = "",
  as: Element = "div",
  testId,
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article" | "li";
  testId?: string;
}) {
  return (
    <Element
      className={`rounded-xl border border-border-subtle bg-surface ${className}`}
      data-testid={testId}
    >
      {children}
    </Element>
  );
}

/** Small uppercase label. Used for lab numbers and section eyebrows. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="tabular-figure text-xs uppercase tracking-[0.18em] text-ink-subtle">
      {children}
    </p>
  );
}

const TONE_CLASSES: Record<ObservationTone, string> = {
  neutral: "border-border-strong bg-surface-sunken text-ink-muted",
  positive: "border-positive bg-positive-wash text-positive",
  caution: "border-caution bg-caution-wash text-caution",
  critical: "border-critical bg-critical-wash text-critical",
};

/**
 * A status pill. `label` is the meaning in words — the colour repeats it, it
 * never replaces it.
 */
export function Pill({
  tone = "neutral",
  children,
  testId,
}: {
  tone?: ObservationTone;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${TONE_CLASSES[tone]}`}
      data-testid={testId}
    >
      {children}
    </span>
  );
}

/** A figure: a number with the label that gives it meaning. */
export function Figure({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div className="rounded-lg border border-border-subtle bg-surface-sunken p-4">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd
        className={`tabular-figure mt-1 text-ink ${emphasis ? "text-2xl" : "text-lg"}`}
      >
        {value}
      </dd>
    </div>
  );
}

/**
 * A bordered notice panel: an uppercase eyebrow above a short body.
 *
 * Extracted so every notice on a page is identical BY CONSTRUCTION rather than
 * by two sets of classes that happen to match today. The disclaimer uses it too.
 */
export function NoticePanel({
  eyebrow,
  label,
  children,
  testId,
}: {
  eyebrow: string;
  /** Accessible name for the region. Defaults to the eyebrow. */
  label?: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <aside
      aria-label={label ?? eyebrow}
      className="rounded-xl border border-border-strong bg-surface-sunken p-5"
      data-testid={testId}
    >
      <p className="tabular-figure text-xs uppercase tracking-[0.18em] text-ink-subtle">
        {eyebrow}
      </p>
      <div className="mt-2 text-ink-muted">{children}</div>
    </aside>
  );
}

/**
 * The educational disclaimer, rendered prominently rather than buried.
 *
 * `variant="page"` is the in-content treatment; `variant="footer"` is the quieter
 * repeat at the bottom of a page.
 */
export function Disclaimer({
  text,
  variant = "page",
}: {
  text: string;
  variant?: "page" | "footer";
}) {
  if (variant === "footer") {
    return (
      <p className="text-sm text-ink-subtle" data-testid="disclaimer">
        {text}
      </p>
    );
  }

  return (
    <NoticePanel
      eyebrow="Educational simulation"
      label="Educational disclaimer"
      testId="disclaimer"
    >
      {text}
    </NoticePanel>
  );
}

/**
 * The primary way into the learning area.
 *
 * A plain link, not a button with a click handler: sign-in is a navigation, so
 * it works without JavaScript, can be opened in a new tab, and needs no client
 * component. `/auth/signin` mints the CSRF state and redirects onward.
 */
export function SignInWithLudwitt({
  label = "Sign in with Ludwitt",
}: {
  label?: string;
}) {
  return (
    <a
      href="/auth/signin"
      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-5 py-2.5 font-medium text-accent-on hover:bg-accent-hover"
      data-testid="sign-in-with-ludwitt"
    >
      {label}
    </a>
  );
}

/** Section heading with an optional lead paragraph. */
export function SectionHeading({
  id,
  eyebrow,
  title,
  lead,
  level = 2,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  lead?: string;
  level?: 2 | 3;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className="flex flex-col gap-2">
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <Heading
        id={id}
        className={
          level === 2
            ? "text-2xl font-semibold tracking-tight text-ink"
            : "text-lg font-semibold text-ink"
        }
      >
        {title}
      </Heading>
      {lead ? <p className="text-ink-muted">{lead}</p> : null}
    </div>
  );
}
