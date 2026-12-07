#!/usr/bin/env node
/**
 * No-Edge-Runtime guard for the App Router.
 *
 * The frontend ships to Cloudflare Workers through OpenNext (`@opennextjs/cloudflare`), which runs
 * every route on the Node.js runtime (the Worker's `nodejs_compat` flag) and does not support the
 * Edge Runtime for routes. A route that declares
 *
 *     export const runtime = 'edge';
 *
 * fails `opennextjs-cloudflare build` ("Edge runtime is not supported"), ~10 minutes into
 * `cf-build`, in CI, after the whole Next build has already succeeded — the most expensive
 * possible place to learn it. So this guard reproduces the rule statically, in milliseconds.
 *
 * It used to enforce the OPPOSITE rule (every dynamic route MUST be edge) while the app deployed
 * through `@cloudflare/next-on-pages`. The inversion is the migration (REL-G018): a route that
 * becomes dynamic needs no declaration at all now.
 *
 * Middleware (`src/middleware.ts`) is unaffected: Next compiles it for the edge and OpenNext
 * supports that. It declares no runtime.
 *
 * Rule lives in `lib/edgeRuntimeViolations.mjs` (tested in `src/lib/edgeRuntimeViolations.test.ts`).
 * Run via `npm run check:edge-runtime`; wired into `npm test` and into the frontend deploy job,
 * before `cf-build`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findEdgeRuntimeViolations, ROUTE_MODULE } from './lib/edgeRuntimeViolations.mjs';
import { findSecretRouteViolations } from './lib/secretRouteDynamic.mjs';

const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
const appDir = resolve(here, '../src/app');

function collect(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (ROUTE_MODULE.test(entry.name)) out.push(full);
  }
  return out;
}

const routeModules = collect(appDir).map((file) => ({
  file: relative(appDir, file).split('\\').join('/'),
  source: readFileSync(file, 'utf8'),
}));

const edgeViolations = findEdgeRuntimeViolations(routeModules);
const secretViolations = findSecretRouteViolations(routeModules);

if (edgeViolations.length > 0 || secretViolations.length > 0) {
  console.error(`❌  Edge Runtime check failed (${edgeViolations.length + secretViolations.length} route module(s)):\n`);
  for (const v of [...edgeViolations, ...secretViolations]) console.error(`  - ${v.file}  ${v.problem}`);
  if (edgeViolations.length > 0) {
    console.error(
      '\n   OpenNext runs every route on the Node.js runtime, and its build fails on' +
        "\n     export const runtime = 'edge';" +
        '\n   Delete the declaration. A dynamic route needs no runtime export at all, and' +
        '\n   an invalid param should still 404 via notFound().\n',
    );
  }
  if (secretViolations.length > 0) {
    console.error(
      '\n   A route under a secret path segment ([token], …) must never be served from a cache: a revoked' +
        '\n   link has to stop working at once. Add' +
        "\n     export const dynamic = 'force-dynamic';\n",
    );
  }
  process.exit(1);
}

console.log(
  '✅  Edge Runtime check passed — no route declares the Edge Runtime, and every secret-link route is force-dynamic.',
);
