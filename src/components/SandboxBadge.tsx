import { env } from "@/lib/env";

/**
 * Visible marker that this deployment is talking to the Ludwitt SANDBOX.
 *
 * Renders nothing in production. It exists so a sandbox build can never be
 * mistaken for the real thing at a glance — the environment split is enforced in
 * configuration, and this makes it observable.
 *
 * It deliberately shows no credential, no app id, and no endpoint.
 */
export function SandboxBadge() {
  if (env.ludwitt.environment !== "sandbox") return null;

  return (
    <p
      className="inline-flex items-center gap-2 rounded-full border border-caution bg-caution-wash px-3 py-1 text-xs font-medium text-caution"
      data-testid="sandbox-badge"
    >
      {/* Paired with text, never colour alone. */}
      <span aria-hidden="true">●</span>
      Ludwitt Sandbox
    </p>
  );
}
