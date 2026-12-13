/**
 * The rule behind the secret-link half of `check-edge-runtime.mjs`, as a pure function so it can be tested.
 *
 * A page whose path carries a per-request secret (`/sign/<token>`, `/deal/<token>`, …) must render on
 * every request. On the Edge Runtime that was automatic; under OpenNext a route with no dynamic API
 * can be cached and re-served, so a REVOKED link would keep working. `export const dynamic =
 * 'force-dynamic'` is what makes a revoked link stop working immediately.
 */
import { stripComments } from '../../../scripts/lib/stripComments.mjs';

/** Dynamic-segment names that carry a revocable credential. Data: add a name here, not a code path. */
export const SECRET_PARAM_NAMES = ['token', 'shareToken', 'signToken', 'inviteToken', 'accessToken', 'secret'];

const FORCE_DYNAMIC = /export\s+const\s+dynamic\s*=\s*['"]force-dynamic['"]/;
const SECRET_SEGMENT = new RegExp(`(^|/)\\[(${SECRET_PARAM_NAMES.join('|')})\\](/|$)`);
const ENTRY = /(^|\/)(page|route)\.(tsx|ts)$/;

/**
 * @param {{ file: string, source: string }[]} routeModules modules under src/app; `file` is `/`-separated and app-relative.
 * @returns {{ file: string, problem: string }[]}
 */
export function findSecretRouteViolations(routeModules) {
  const violations = [];
  for (const { file, source } of routeModules) {
    if (!ENTRY.test(file) || !SECRET_SEGMENT.test(file)) continue;
    if (!FORCE_DYNAMIC.test(stripComments(source))) {
      violations.push({ file, problem: "secret-link route lacks export const dynamic = 'force-dynamic'" });
    }
  }
  return violations;
}
