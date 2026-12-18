/**
 * Platform feature interest — "I want this", counted for the operator (no notification is promised).
 *
 * ── ONE PRIMITIVE, NOT A SECOND DEMAND TABLE ─────────────────────────────────
 * This rides the waitlist (`./waitlist.ts`, `waitlist_entries`). A platform feature
 * is a list key in the reserved `platform:` namespace (written only through
 * `joinPlatformList`, never through a tenant's own `joinList`), a person is their account email, and the `(list_key, email)`
 * unique index is what makes a repeated click idempotent per person: pressing
 * "Use your own domain" ten times is one person who wants it, not ten.
 *
 * ── WHOSE ROW, AND WHO MAY READ IT ───────────────────────────────────────────
 * A row records the workspace the person clicked from (`tenant_id`), so the
 * operator can count people AND workspaces. The person is keyed by email, which
 * is unique across the whole deployment, so "has this person already asked?" is
 * a deployment-wide uniqueness check on the caller's own email wherever they asked
 * from (`global_uniqueness`), with the email resolved server-side from the session.
 * The cross-tenant demand read ({@link featureDemand}) is superadmin-only and is
 * restricted to {@link PLATFORM_FEATURES}: a tenant's own product waitlists live
 * in the same table and are never part of it.
 */

import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tenants, waitlistEntries } from '../../infrastructure/database/schema';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { recordActivity, type ActorIdentity } from '../activity/activityLog';
import { joinPlatformList, WaitlistError } from './waitlist';

/**
 * The platform features people can ask for. Each is a `waitlist_entries.list_key` in the
 * reserved `platform:` namespace, which tenant waitlists can never write or read; the
 * console maps each key to its label.
 */
export const PLATFORM_FEATURES = ['platform:custom-domain'] as const;
export type PlatformFeature = (typeof PLATFORM_FEATURES)[number];

/** Rows returned to the operator console. Demand rows are one per person per feature. */
export const FEATURE_DEMAND_ROW_CAP = 500;

/** The operator console's cache key; dropped on every new registration. */
export const FEATURE_DEMAND_CACHE_KEY = 'admin:feature-demand:v1';

export interface FeatureInterest {
  interested: boolean;
  /** ISO time the person first asked; null when they have not. */
  registeredAt: string | null;
}

export interface FeatureDemandTotal {
  feature: PlatformFeature;
  /** Distinct people (account emails) who asked. */
  people: number;
  /** Distinct workspaces they asked from. */
  workspaces: number;
  firstAt: string | null;
  lastAt: string | null;
}

export interface FeatureDemandRow {
  id: number;
  feature: string;
  tenantId: number | null;
  tenantName: string | null;
  email: string;
  /** Where the click came from, e.g. `project:42`. */
  source: string | null;
  createdAt: string;
}

export interface FeatureDemand {
  features: FeatureDemandTotal[];
  rows: FeatureDemandRow[];
}

const normaliseEmail = (email: string): string => email.trim().toLowerCase();

const toIso = (value: Date | string | null | undefined): string | null => {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/** Has this person already asked for `feature`, from any workspace? */
export async function getFeatureInterest(db: Db, feature: PlatformFeature, email: string): Promise<FeatureInterest> {
  const [row] = await db
    .select({ createdAt: waitlistEntries.createdAt })
    .from(waitlistEntries)
    .where(acrossTenants(waitlistEntries, 'global_uniqueness', and(
      eq(waitlistEntries.listKey, feature),
      eq(waitlistEntries.email, normaliseEmail(email)),
    )))
    .limit(1);
  return row ? { interested: true, registeredAt: toIso(row.createdAt) } : { interested: false, registeredAt: null };
}

/**
 * Record that this person wants `feature`. Idempotent per person: a second call
 * returns the first registration and writes nothing — no second row, no second
 * audit event, no cache drop — so the operator's count is people, not clicks.
 */
export async function registerFeatureInterest(
  env: Env,
  db: Db,
  input: { feature: PlatformFeature; tenantId: number; email: string; actor: ActorIdentity; source?: string | null; projectId?: number | null },
): Promise<FeatureInterest> {
  const existing = await getFeatureInterest(db, input.feature, input.email);
  if (existing.interested) return existing;

  let createdAt: Date | string;
  try {
    const row = await joinPlatformList(db, input.tenantId, {
      listKey: input.feature,
      email: input.email,
      referrer: input.source ?? null,
    });
    createdAt = row.createdAt;
  } catch (error) {
    // The unique index won a race: the same person registered a moment ago, possibly
    // from another workspace (where this tenant's scoped re-read cannot see the row).
    if (!(error instanceof WaitlistError)) throw error;
    const raced = await getFeatureInterest(db, input.feature, input.email);
    if (raced.interested) return raced;
    throw error;
  }

  await recordActivity(env, db, {
    tenantId: input.tenantId,
    projectId: input.projectId ?? null,
    actor: input.actor,
    verb: 'feature_interest.registered',
    targetType: 'platform_feature',
    targetId: input.feature,
    metadata: { source: input.source ?? null },
  });
  await invalidateCached(env, FEATURE_DEMAND_CACHE_KEY);
  return { interested: true, registeredAt: toIso(createdAt) };
}

/**
 * Who wants what, platform-wide — the superadmin console's read. Every feature in
 * {@link PLATFORM_FEATURES} is reported, at zero when nobody has asked yet, so
 * "no demand" is an answer rather than a missing line.
 */
export async function featureDemand(env: Env, db: Db): Promise<FeatureDemand> {
  return getOrSetCached<FeatureDemand>(env, FEATURE_DEMAND_CACHE_KEY, async () => {
    const platformRows = acrossTenants(
      waitlistEntries,
      'platform_admin',
      inArray(waitlistEntries.listKey, [...PLATFORM_FEATURES]),
    );
    const totals = await db
      .select({
        feature: waitlistEntries.listKey,
        people: sql<number>`count(distinct ${waitlistEntries.email})::int`,
        workspaces: sql<number>`count(distinct ${waitlistEntries.tenantId})::int`,
        firstAt: sql<string | null>`min(${waitlistEntries.createdAt})`,
        lastAt: sql<string | null>`max(${waitlistEntries.createdAt})`,
      })
      .from(waitlistEntries)
      .where(platformRows)
      .groupBy(waitlistEntries.listKey);

    const rows = await db
      .select({
        id: waitlistEntries.id,
        feature: waitlistEntries.listKey,
        tenantId: waitlistEntries.tenantId,
        email: waitlistEntries.email,
        source: waitlistEntries.referrer,
        createdAt: waitlistEntries.createdAt,
      })
      .from(waitlistEntries)
      .where(platformRows)
      .orderBy(desc(waitlistEntries.createdAt))
      .limit(FEATURE_DEMAND_ROW_CAP);

    const tenantIds = [...new Set(rows.map((row) => row.tenantId).filter((id): id is number => id != null))];
    const names = new Map<number, string>();
    if (tenantIds.length > 0) {
      const found = await db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(inArray(tenants.id, tenantIds));
      for (const tenant of found) names.set(tenant.id, tenant.name);
    }

    const byFeature = new Map(totals.map((total) => [total.feature, total]));
    return {
      features: PLATFORM_FEATURES.map((feature) => {
        const total = byFeature.get(feature);
        return {
          feature,
          people: Number(total?.people ?? 0),
          workspaces: Number(total?.workspaces ?? 0),
          firstAt: toIso(total?.firstAt),
          lastAt: toIso(total?.lastAt),
        };
      }),
      rows: rows.map((row) => ({
        id: row.id,
        feature: row.feature,
        tenantId: row.tenantId,
        tenantName: row.tenantId != null ? (names.get(row.tenantId) ?? null) : null,
        email: row.email,
        source: row.source,
        createdAt: toIso(row.createdAt) ?? '',
      })),
    };
  }, { kvTtlSeconds: 300 });
}
