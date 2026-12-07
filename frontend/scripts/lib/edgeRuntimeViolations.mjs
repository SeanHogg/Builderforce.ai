/**
 * The rule behind `check-edge-runtime.mjs`, as a pure function so it can be tested.
 *
 * The frontend ships to Cloudflare Workers through OpenNext (`@opennextjs/cloudflare`), which runs
 * every App Router route on the Node.js runtime (`nodejs_compat`) and does NOT support the Edge
 * Runtime for routes: a route that declares it fails the OpenNext build. (Middleware is the one
 * piece Next always compiles for the edge, and it never declares a runtime.)
 *
 * Only a real `export const runtime = 'edge'` counts — one that survives comment stripping, so a
 * comment explaining why a route no longer declares it does not trip the guard.
 */

const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const LINE_COMMENT = /^\s*\/\/.*$/gm;

/** Source with block and whole-line comments removed (so prose that mentions a rule is not a violation). */
export function stripComments(source) {
  return source.replace(BLOCK_COMMENT, '').replace(LINE_COMMENT, '');
}

/**
 * Route entry points, the layouts/templates whose segment config they inherit, and the metadata file
 * conventions (`opengraph-image`, `icon`, `sitemap`, …), which are route modules too and take the same
 * segment config.
 */
export const ROUTE_MODULE =
  /^(page|layout|route|template|default|error|global-error|loading|not-found|opengraph-image|twitter-image|icon|apple-icon|sitemap|robots|manifest)\.(tsx|ts)$/;

/** `export const runtime = 'edge'`, either quote style. */
export const EDGE_RUNTIME_EXPORT = /export\s+const\s+runtime\s*=\s*['"]edge['"]/;

/**
 * @param {{ file: string, source: string }[]} routeModules page/layout/route modules under src/app.
 * @returns {{ file: string, problem: string }[]}
 */
export function findEdgeRuntimeViolations(routeModules) {
  const violations = [];
  for (const { file, source } of routeModules) {
    const code = stripComments(source);
    if (EDGE_RUNTIME_EXPORT.test(code)) {
      violations.push({ file, problem: "declares runtime = 'edge'" });
    }
  }
  return violations;
}
