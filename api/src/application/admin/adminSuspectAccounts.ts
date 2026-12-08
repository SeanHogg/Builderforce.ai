/**
 * Suspect accounts — a review surface, not an automatic purge.
 *
 * Migration 0285 introduced the signup OTP gate and backfilled
 * `email_verified_at = created_at` for EVERY account that already existed —
 * necessary (nobody could be locked out retroactively) and, for the fake accounts
 * created before the gate, a free pass. The backfill left a signature:
 * `email_verified_at = created_at` to the second is not something a real
 * verification produces. Combined with "never signed in" and a disposable mail
 * domain, that is enough to review by hand.
 */
import { sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';

/**
 * Throwaway-mail domains, for the pre-OTP account review.
 *
 * Deliberately a short, hand-picked list rather than a downloaded blocklist:
 * this is one signal out of three on a screen a human reads, and a 100k-entry
 * list would put a megabyte in the Worker to make a heuristic marginally
 * better at something nobody automates on.
 */
export const DISPOSABLE_DOMAINS = [
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.info', 'sharklasers.com',
  'yopmail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org',
  'trashmail.com', 'getnada.com', 'dispostable.com', 'maildrop.cc',
  'fakeinbox.com', 'throwawaymail.com', 'mailnesia.com', 'spamgourmet.com',
  'discard.email', 'mohmal.com', 'moakt.com', 'emailondeck.com',
];

/** Most ids one revoke call acts on. */
export const SUSPECT_REVOKE_MAX = 500;

export async function listSuspectAccounts(db: Db): Promise<unknown[]> {
  const rows = await db.execute(sql`
    SELECT
      u.id,
      u.email,
      u.username,
      u.created_at        AS "createdAt",
      u.last_login_at     AS "lastLoginAt",
      u.email_verified_at AS "emailVerifiedAt",
      -- The 0285 signature: verified in the same second the account was made.
      (u.email_verified_at IS NOT NULL
        AND ABS(EXTRACT(EPOCH FROM (u.email_verified_at - u.created_at))) < 2) AS "backfilledVerification",
      (u.last_login_at IS NULL) AS "neverSignedIn",
      (lower(split_part(u.email, '@', 2)) IN ${DISPOSABLE_DOMAINS}) AS "disposableDomain",
      COUNT(DISTINCT tm.tenant_id)::int AS "tenantCount"
    FROM users u
    LEFT JOIN tenant_members tm ON tm.user_id = u.id AND tm.is_active = true
    WHERE u.is_superadmin = false
      AND (
        u.last_login_at IS NULL
        OR lower(split_part(u.email, '@', 2)) IN ${DISPOSABLE_DOMAINS}
      )
      AND u.email_verified_at IS NOT NULL
      AND ABS(EXTRACT(EPOCH FROM (u.email_verified_at - u.created_at))) < 2
    GROUP BY u.id, u.email, u.username, u.created_at, u.last_login_at, u.email_verified_at
    ORDER BY u.created_at DESC
    LIMIT 500
  `);
  return rows.rows;
}

/** The usable ids of a revoke request: non-empty strings, capped. */
export function suspectRevokeIds(raw: ReadonlyArray<unknown> | null | undefined): string[] {
  return (raw ?? []).filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, SUSPECT_REVOKE_MAX);
}

/**
 * Clear the verification stamp (returns how many accounts changed). Not a delete:
 * the person gets the ordinary "verify your email" path on next sign-in, and a real
 * account caught by the heuristic recovers itself. Superadmins are excluded in SQL
 * as well as in the read — a wrong id must not be able to lock the operator out.
 */
export async function revokeSuspectVerification(db: Db, userIds: string[]): Promise<number> {
  const rows = await db.execute(sql`
    UPDATE users
    SET email_verified_at = NULL
    WHERE id IN ${userIds} AND is_superadmin = false
    RETURNING id
  `);
  return rows.rows.length;
}
