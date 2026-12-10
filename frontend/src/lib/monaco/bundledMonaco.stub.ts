/**
 * Server and edge stand-in for `bundledMonaco.ts` (aliased in next.config.js).
 *
 * The real module names Monaco's workers with `new Worker(new URL(…, import.meta.url))`, which makes webpack emit
 * every worker (the TypeScript one alone is megabytes) into the server build as well: that pushed the Worker's
 * source maps past Cloudflare's 60 MiB ceiling. Editors are `ssr: false`, so the server never loads Monaco.
 */
export function loadMonacoReact(): never {
  throw new Error('Monaco loads only in the browser');
}
