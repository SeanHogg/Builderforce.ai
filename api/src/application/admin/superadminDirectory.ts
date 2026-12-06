/**
 * The platform's superadmins as a RECIPIENT list — the one query behind "email the
 * on-call superadmins", "who can a non-superadmin message" and "seat the superadmins
 * on an associate's board". (The membership PREDICATES — is this caller / this
 * workspace operator-owned — live in `tenant/platformOperator`.)
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { users } from '../../infrastructure/database/schema';

export interface SuperadminRecipient {
  id: string;
  email: string;
  name: string | null;
  isSuperadmin: true;
}

export async function listSuperadmins(db: Db): Promise<SuperadminRecipient[]> {
  const rows = await db
    .select({ id: users.id, email: users.email, name: users.displayName })
    .from(users)
    .where(eq(users.isSuperadmin, true));
  return rows.map((row) => ({ ...row, isSuperadmin: true as const }));
}
