/**
 * Test stub for the `server-only` marker package.
 *
 * The real package throws unless it is resolved under React's `react-server`
 * condition, which Vitest's Node environment does not set. Aliasing it here lets
 * unit tests import server-only modules directly, while the real package still
 * guards the actual Next.js client bundle at build time.
 */
export {};
