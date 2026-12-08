/** Book-a-demo pipeline: list newest-first, update status as sales works them. */
import { sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';

export const SALES_LEAD_STATUSES = ['new', 'contacted', 'qualified', 'closed'] as const;

export async function listSalesLeads(db: Db, status: string): Promise<unknown[]> {
  const rows = await db.execute(sql`
    SELECT id, name, email, company, interest, message, source, locale,
           visitor_id AS "visitorId", status, created_at AS "createdAt"
    FROM sales_leads
    ${status ? sql`WHERE status = ${status}` : sql``}
    ORDER BY created_at DESC
    LIMIT 500
  `);
  return rows.rows;
}

/** The updated lead (`id`, `status`), or null when it does not exist. */
export async function updateSalesLeadStatus(db: Db, id: string, status: string): Promise<unknown | null> {
  const rows = await db.execute(sql`
    UPDATE sales_leads SET status = ${status} WHERE id = ${id}
    RETURNING id, status
  `);
  return rows.rows[0] ?? null;
}
