/**
 * THE rule for "is this user exempt from plan USAGE LIMITS (and their upgrade walls)?"
 *
 * `users.usage_limits_exempt` is a per-user override the platform admin sets from the
 * user's account in the admin console:
 *   - `null`  → the default: exempt iff the user is a platform superadmin;
 *   - `true`  → exempt, whoever they are;
 *   - `false` → enforced, EVEN for a superadmin (so the owner can test the Free experience).
 *
 * This is ONLY the limit dimension. Superadmin AUTHORITY (admin routes, admin tools,
 * mediation, fact deletion, …) stays on `isSuperadmin` and never reads this.
 *
 * The SQL twin is `infrastructure/database/usageLimitsExemptSql` — the same
 * `coalesce(usage_limits_exempt, is_superadmin)` — so a query and the code can never disagree.
 */
export interface UsageLimitsExemptInput {
  isSuperadmin: boolean;
  usageLimitsExempt: boolean | null | undefined;
}

export function isUsageLimitsExempt(input: UsageLimitsExemptInput): boolean {
  return input.usageLimitsExempt ?? input.isSuperadmin;
}

/** The admin-settable override values — `null` restores the default. */
export type UsageLimitsExemptSetting = boolean | null;
