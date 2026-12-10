/**
 * Small pure formatters shared by the manager report's findings and section renderers:
 * ages, shares, tri-state tier values and the auto-staff grant sentence.
 */
import type { ManagerOverview, ManagerPolicy } from '../builderforceApi';
import { formatAge } from '../duration';

/** Elapsed ms since an ISO stamp, or null when either end is unknown/unparseable. */
export function ageMs(iso: string | null | undefined, nowMs: number | null): number | null {
  if (!iso || nowMs == null) return null;
  const then = Date.parse(iso);
  return Number.isFinite(then) ? nowMs - then : null;
}

/** "2026-07-25T09:00:00.000Z (7d 04h ago)" — the stamp AND the distance from now. */
export function stampWithAge(iso: string | null | undefined, nowMs: number | null): string {
  if (!iso) return '(never)';
  const age = ageMs(iso, nowMs);
  return age == null ? iso : `${iso} (${formatAge(age)} ago)`;
}

/** "300 of 300 (100%)" — a bare count hides whether it is the whole backlog. */
export function share(part: number, whole: number): string {
  if (whole <= 0) return `${part}`;
  return `${part} of ${whole} (${Math.round((part / whole) * 100)}%)`;
}

/** Tri-state project-tier value: `null` means "inherit the workspace answer", NOT "no". */
export function tri(value: unknown): string {
  if (value === null || value === undefined) return 'inherit';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return String(value);
}

/** The workspace's STORED opinion, not its already-resolved policy. Older APIs did not
 * send `tenantConfig`, so retain their resolved value as a compatibility fallback. */
export function workspaceTierValue(
  tenantConfig: ManagerOverview['tenantConfig'],
  tenantPolicy: ManagerPolicy,
  key: keyof ManagerPolicy,
): unknown {
  if (tenantConfig === undefined) return tenantPolicy[key];
  if (tenantConfig === null) return null;
  return (tenantConfig as unknown as Record<string, unknown>)[key] ?? null;
}

/**
 * The EFFECTIVE column, which — unlike the two tier columns — can never legitimately say
 * "inherit": it IS the resolved fold, so an absent value there means the deployed API does
 * not report that key at all (the report ships from the frontend and can be newer than the
 * Worker). Printing `tri()` there rendered that gap as "inherit", a real-looking answer in
 * the one column a reader trusts most — observed on 2026-07-31, where `allowAutoStaffLanes`
 * read `inherit / [project: inherit · workspace: inherit]` on an api build that predated the
 * field, and would have read identically had the grant genuinely been withheld.
 */
export function effective(value: unknown): string {
  if (value === null || value === undefined) return 'NOT REPORTED by this API build';
  return tri(value);
}

/**
 * What a `lane_unconfigured` cohort means depends entirely on whether the manager was
 * ALLOWED to configure the stage, so this sentence decides how the finding is read — and
 * that is exactly why "absent" needs its own third branch rather than falling into "off".
 * A falsy check would tell an operator the permission is withheld on an API build that
 * never reports the field, sending them to a policy panel to turn off something already off.
 */
export function autoStaffGrant(policy: ManagerPolicy): string {
  // The type says `boolean` because the CURRENT API always folds a value; the widening is
  // deliberate, because the wire is where that guarantee actually holds and an older
  // deploy simply omits the key.
  const grant = policy.allowAutoStaffLanes as boolean | undefined;
  if (grant == null) {
    return 'Whether the manager may configure such a stage on its own is NOT REPORTED by this API build (allowAutoStaffLanes arrived in api 2026.7.195) — read the grant off a capture from a current deploy before concluding the permission is withheld.';
  }
  if (grant) {
    return 'The manager IS permitted to configure such a stage, so a cohort still standing means its remedy ran and did not clear — check the board-staffing block below for what it tried.';
  }
  return 'The manager is NOT permitted to configure a stage on its own (allowAutoStaffLanes is off), so it is reporting this deliberately rather than failing at it. Either declare a required role on the stage, staff an agent to it, or grant that permission on the Manager policy panel — with the caveat that granting it starts every ticket sitting there.';
}
