/**
 * THE username generator for every account-creation path: the OAuth callback,
 * SSO sign-in and the LTI launch bridge. One alphabet and one fallback, because
 * two paths that produce differently-shaped handles make the username look
 * arbitrary to the person who has to live with it.
 */

import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { users } from '../../infrastructure/database/schema';

/** Attempts before giving up on the email-derived base and falling back to `user_<8 hex>`. */
const ATTEMPTS = 5;

/**
 * A username derived from `email`'s local part (`[a-z0-9_]`, at most 20 chars),
 * deduped: the bare base first, then the base cut to 16 chars plus `_<4 hex>`,
 * and `user_<8 hex>` when every attempt was taken.
 */
export async function uniqueUsername(db: Db, email: string): Promise<string> {
  const base = email.split('@')[0]!.replace(/[^a-z0-9_]/gi, '_').toLowerCase().slice(0, 20);
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base.slice(0, 16)}_${crypto.randomUUID().slice(0, 4)}`;
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.username, candidate)).limit(1);
    if (!taken) return candidate;
  }
  return `user_${crypto.randomUUID().slice(0, 8)}`;
}
