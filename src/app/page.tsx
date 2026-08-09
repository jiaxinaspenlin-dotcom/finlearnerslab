import { EDUCATIONAL_DISCLAIMER } from "@/lib/disclaimer";

/**
 * Placeholder homepage.
 *
 * Stage 3 replaces this with the real marketing/introduction page (lab cards,
 * learning approach, progress when authenticated, Ludwitt launch context).
 * It exists now so the foundation has a route that actually builds and renders.
 */
export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-16">
      <header className="flex flex-col gap-3">
        <p className="finlab-figure text-xs uppercase tracking-[0.2em] text-ink-subtle">
          Hult · Ludwitt learning
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-ink">FinLab</h1>
        <p className="text-lg text-ink-muted">Financial experiments for real life.</p>
      </header>

      <section aria-labelledby="status-heading" className="flex flex-col gap-3">
        <h2 id="status-heading" className="text-xl font-semibold text-ink">
          Foundation in place
        </h2>
        <p className="text-ink-muted">
          The application scaffold, database schema, environment validation, and
          test harness are installed. Learning labs and the Ludwitt integration
          are built in the stages that follow.
        </p>
      </section>

      <footer className="mt-auto border-t border-border-subtle pt-6">
        <p className="text-sm text-ink-subtle">{EDUCATIONAL_DISCLAIMER}</p>
      </footer>
    </main>
  );
}
