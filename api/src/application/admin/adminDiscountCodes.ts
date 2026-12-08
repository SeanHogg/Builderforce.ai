/**
 * Discount codes — the superadmin's signup/checkout offers: the field rules,
 * the list with redemption counts, create and patch. (Reserving and redeeming a
 * code is the tenant side: `tenant/discountCodeService`, which also owns the
 * code normalization used here.)
 */
import { eq, sql } from 'drizzle-orm';
import { InternalError } from '../../domain/shared/errors';
import type { Db } from '../../infrastructure/database/connection';
import { discountCodes } from '../../infrastructure/database/schema';
import { normalizeDiscountCode } from '../tenant/discountCodeService';

/**
 * Field rules for a discount code. Create and patch enforce the same three, so
 * each is stated once here and returns the 400 message (null when valid).
 */
export function discountCodeError(code: string): string | null {
  return /^[A-Z0-9_-]{3,64}$/.test(code) ? null : 'Code must be 3–64 letters, numbers, _ or -';
}

export function discountPercentError(percentOff: number): string | null {
  return Number.isInteger(percentOff) && percentOff >= 1 && percentOff <= 100
    ? null
    : 'percentOff must be an integer from 1 to 100';
}

export function discountDurationError(durationYears: number): string | null {
  return Number.isInteger(durationYears) && durationYears >= 1 && durationYears <= 20
    ? null
    : 'durationYears must be an integer from 1 to 20';
}

type DiscountCodeInsert = typeof discountCodes.$inferInsert;

export interface NewDiscountCodeInput {
  code?: string | null;
  percentOff?: unknown;
  durationYears?: unknown;
  applicablePlan?: unknown;
  billingCycle?: unknown;
  isActive?: boolean | null;
}

export interface DiscountCodePatchInput {
  code?: string;
  percentOff?: number;
  durationYears?: number;
  applicablePlan?: 'pro' | 'teams';
  billingCycle?: 'monthly' | 'yearly';
  isActive?: boolean;
}

export async function listDiscountCodes(db: Db) {
  const rows = await db.execute(sql`
    SELECT dc.id, dc.code, dc.percent_off AS "percentOff",
           dc.applicable_plan AS "applicablePlan", dc.billing_cycle AS "billingCycle",
           dc.duration_years AS "durationYears", dc.is_active AS "isActive",
           dc.created_at AS "createdAt", dc.updated_at AS "updatedAt",
           COUNT(dr.id)::int AS "redemptionCount",
           COUNT(dr.id) FILTER (WHERE dr.status = 'redeemed')::int AS "redeemedCount"
    FROM discount_codes dc
    LEFT JOIN discount_redemptions dr ON dr.discount_code_id = dc.id
    GROUP BY dc.id
    ORDER BY dc.created_at DESC
  `);
  return rows.rows;
}

/**
 * Validate a create request and, when it is valid and the code is free, store it.
 * `{ error, status }` for a rule violation (400) or a taken code (409).
 */
export async function createDiscountCode(db: Db, input: NewDiscountCodeInput, actorUserId: string) {
  const code = normalizeDiscountCode(input.code ?? '');
  const percentOff = Number(input.percentOff);
  const durationYears = Number(input.durationYears);
  const invalid = discountCodeError(code) ?? discountPercentError(percentOff) ?? discountDurationError(durationYears);
  if (invalid) return { error: invalid, status: 400 as const };
  const applicablePlan = input.applicablePlan === 'teams' ? 'teams' : 'pro';
  const billingCycle = input.billingCycle === 'monthly' ? 'monthly' : 'yearly';
  const [existing] = await db.select({ id: discountCodes.id }).from(discountCodes).where(eq(discountCodes.code, code)).limit(1);
  if (existing) return { error: 'Discount code already exists', status: 409 as const };
  const [created] = await db.insert(discountCodes).values({
    code, percentOff, durationYears, applicablePlan, billingCycle,
    isActive: input.isActive ?? true,
    createdByUserId: actorUserId,
  }).returning();
  if (!created) throw new InternalError('Failed to create discount code');
  return { discountCode: created };
}

/** The column updates a patch body asks for (the code normalized), or the first rule it breaks. */
export function discountCodeUpdates(body: DiscountCodePatchInput): { updates: Partial<DiscountCodeInsert> } | { error: string } {
  const updates: Partial<DiscountCodeInsert> = { updatedAt: new Date() };
  if (body.code !== undefined) {
    const code = normalizeDiscountCode(body.code);
    const invalid = discountCodeError(code);
    if (invalid) return { error: invalid };
    updates.code = code;
  }
  if (body.percentOff !== undefined) {
    const invalid = discountPercentError(body.percentOff);
    if (invalid) return { error: invalid };
    updates.percentOff = body.percentOff;
  }
  if (body.durationYears !== undefined) {
    const invalid = discountDurationError(body.durationYears);
    if (invalid) return { error: invalid };
    updates.durationYears = body.durationYears;
  }
  if (body.applicablePlan !== undefined) updates.applicablePlan = body.applicablePlan;
  if (body.billingCycle !== undefined) updates.billingCycle = body.billingCycle;
  if (body.isActive !== undefined) updates.isActive = body.isActive;
  return { updates };
}

/** Apply validated updates; `null` when no such code exists. */
export async function updateDiscountCode(db: Db, id: string, updates: Partial<DiscountCodeInsert>) {
  const [updated] = await db.update(discountCodes).set(updates).where(eq(discountCodes.id, id)).returning();
  return updated ?? null;
}
