import { APP_VERSION } from '@/lib/buildVersion';

/**
 * Public, unauthenticated "which build is live?" probe for the frontend Worker — the
 * twin of the API's GET /health. `commit` is the GIT_SHA var release.yml's
 * deploy-frontend stamps at deploy (`wrangler deploy --var GIT_SHA:<sha>`); it is
 * read at REQUEST time (OpenNext proxies Worker vars onto `process.env`), never
 * inlined at build, and is null when unstamped (local dev).
 *
 * The API's `deploy.status` tool reads this to tell an agent whether its commit is live.
 */
// A GET handler that reads no request is prerendered at build time, which would freeze `commit` at
// null. (It used to be dynamic only because the Edge Runtime is never prerendered.)
export const dynamic = 'force-dynamic';

export function GET(): Response {
  const sha = process.env.GIT_SHA?.trim();
  return Response.json(
    { status: 'ok', worker: 'builderforce-frontend', version: APP_VERSION, commit: sha ? sha : null },
    { headers: { 'cache-control': 'no-store' } },
  );
}
