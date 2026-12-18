/**
 * The generated engine's route matching and site-data access — split out of
 * `handlerEngineSource.ts` (HOST-G015) so that file does not grow.
 *
 * ── THE MATCHER IS GENERATED, NOT COPIED ────────────────────────────────────
 * `:param` routes reach a self-hosted backend through the SAME matcher the platform
 * runs: the source text of `createRouteMatcher` (routeMatch.ts) is embedded here. A
 * converted `GET /todos/:id` therefore answers identically on Builderforce and in the
 * customer's own cloud, and there is no second copy of the precedence rules to drift.
 * The factory references nothing outside its own body, which is what makes its text
 * portable; `__name` is shimmed because a bundler that keeps function names wraps
 * inner functions in calls to it.
 *
 * ── DATA LEAVES THROUGH THE PLATFORM ────────────────────────────────────────
 * A backend in the customer's account has no site datastore. A `data` read and a
 * `dataWrite` append both call the platform's `/api/backend-runtime` with the same
 * workspace key the model calls use. The write goes through the public form
 * endpoint's caps on the platform side (`submitSiteRecord`), so a self-hosted
 * handler cannot write faster or bigger than a form can.
 */

import { createRouteMatcher } from '../routeMatch';
import type { MaterializeContext } from '../hostingStrategy';

/** The matcher as embeddable source: `const ROUTES = (<factory>)();`. */
function routeMatcherSource(): string {
  return [
    '// Generated from Builderforce routeMatch.ts (createRouteMatcher) — the platform\'s own matcher.',
    'const __name = (target) => target;',
    `const ROUTES = (${createRouteMatcher.toString()})();`,
  ].join('\n');
}

/** `readCollection` and `writeCollection` for the generated engine. */
export function renderEngineDataSource(ctx: MaterializeContext): string {
  const base = `${ctx.apiOrigin}/api/backend-runtime/projects/${ctx.projectId}/collections/`;
  return `${routeMatcherSource()}

const COLLECTIONS_URL = ${JSON.stringify(base)};
const KEY_REFUSED = 'BUILDERFORCE_API_KEY was refused by the platform. It must be a workspace API key from Settings > API Keys (bfk_...), not an agent-host key.';

/**
 * Read back what this project's own site collected.
 *
 * The Builderforce-hosted ingress reads its own datastore directly. A backend
 * running in your account has no such datastore, so it asks the platform for the
 * collection over the same API key the model calls use. Without the key it binds
 * empty — the same posture as every other failing step.
 */
async function readCollection(env, args) {
  const key = env.BUILDERFORCE_API_KEY;
  const empty = { collection: args.collection, count: 0, records: [] };
  // A READ binds empty rather than throwing: a missing collection already binds empty
  // by contract (so count-based branching still works and the page renders its empty
  // state). The refusal is logged instead, so it is diagnosable.
  if (!key) return empty;
  const url = new URL(COLLECTIONS_URL + encodeURIComponent(args.collection));
  if (args.limit) url.searchParams.set('limit', String(args.limit));
  if (args.matchField) {
    url.searchParams.set('matchField', args.matchField);
    url.searchParams.set('matchValue', args.matchValue ?? '');
  }
  try {
    const res = await fetch(url.toString(), {
      headers: { Accept: 'application/json', Authorization: \`Bearer \${key}\` },
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401 || res.status === 403) {
      console.error('data step: ' + KEY_REFUSED + ' (' + res.status + ')');
      return empty;
    }
    if (!res.ok) return empty;
    const data = await res.json();
    return {
      collection: args.collection,
      count: typeof data?.count === 'number' ? data.count : (data?.records ?? []).length,
      records: Array.isArray(data?.records) ? data.records : [],
    };
  } catch (error) {
    console.error('Could not read site data', error);
    return empty;
  }
}

/**
 * Append one record to this project's own site collection (\`dataWrite\`).
 *
 * Returns \`{ ok, id }\`, or \`{ ok: false, status, error }\` with the platform's own
 * refusal (400 payload, 404 unknown collection, 429 daily cap). A refused write answers
 * the request with that status: a reply must never claim a record was stored when it
 * was not.
 */
async function writeCollection(env, args) {
  const key = env.BUILDERFORCE_API_KEY;
  if (!key) return { ok: false, status: 500, error: 'dataWrite step: BUILDERFORCE_API_KEY is not set on this backend' };
  try {
    const res = await fetch(COLLECTIONS_URL + encodeURIComponent(args.collection), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: \`Bearer \${key}\` },
      body: JSON.stringify({ record: args.record }),
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401 || res.status === 403) return { ok: false, status: 500, error: 'dataWrite step: ' + KEY_REFUSED };
    let data;
    try {
      data = await res.json();
    } catch (error) {
      console.error('Invalid collection write response', error);
    }
    if (!res.ok) return { ok: false, status: res.status, error: data?.error ?? 'The write was refused' };
    return { ok: true, id: data?.id ?? null };
  } catch (e) {
    return { ok: false, status: 502, error: e instanceof Error ? e.message : 'The write failed' };
  }
}`;
}
