/**
 * Per-key usage / audit-trail query — used by both the owner self-service
 * and superadmin flows so the shape never drifts. Carved out of `tenantApiKeyService`.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { readUsageRows, readUsageTotals, rollingWindowStart, tenantScope, type UsageFilter } from './usageQuery';
import { tenantApiKeys } from '../../infrastructure/database/schema';

export interface TenantApiKeyUsageRow {
  id:               number;
  createdAt:        string;
  model:            string;
  promptTokens:     number;
  completionTokens: number;
  totalTokens:      number;
  retries:          number;
  streamed:         boolean;
  useCase:          string | null;
  metadata:         Record<string, unknown> | null;
  idempotencyKey:   string | null;
  userId:           string | null;
}

interface TenantApiKeyUsageSummary {
  /** Total rows matching the (tenantId, keyId, days) filter. */
  total:            number;
  /** Sum of `total_tokens` across the same window. */
  totalTokens:      number;
  /** Distinct models the key dispatched against in the window. */
  modelCount:       number;
}

export interface TenantApiKeyUsageResult {
  summary: TenantApiKeyUsageSummary;
  rows:    TenantApiKeyUsageRow[];
  /** Echo of the input window for caller convenience. */
  days:    number;
  page:    number;
  limit:   number;
}

/**
 * Audit-trail query for one `bfk_*` key. Returns recent usage rows + a
 * summary aggregation in a single round-trip-safe shape. Tenant-scoped via
 * the `tenantId` parameter so admin and owner callers can both use it
 * without leaking cross-tenant data.
 */
export async function queryTenantApiKeyUsage(
  db: Db,
  args: { tenantId: number; keyId: string; days?: number; page?: number; limit?: number },
): Promise<TenantApiKeyUsageResult> {
  const days  = Math.min(Math.max(args.days  ?? 30,  1),  90);
  const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
  const page  = Math.max(args.page ?? 1, 1);

  // Confirm the key exists for this tenant before exposing usage. Prevents
  // a caller with one tenant's auth from probing another tenant's key ids.
  const [key] = await db
    .select({ id: tenantApiKeys.id })
    .from(tenantApiKeys)
    .where(and(eq(tenantApiKeys.id, args.keyId), eq(tenantApiKeys.tenantId, args.tenantId)))
    .limit(1);
  if (!key) {
    return { summary: { total: 0, totalTokens: 0, modelCount: 0 }, rows: [], days, page, limit };
  }

  // The key row is core; its usage is read through THE usage query use case, which
  // resolves the ledger's own database (operational in prod) — the same filter shape
  // `/llm/v1/usage?detail=true` lists, narrowed to this key.
  const filter: UsageFilter = {
    scope: tenantScope(args.tenantId),
    since: rollingWindowStart(days),
    tenantApiKeyId: args.keyId,
  };
  const [listing, totals] = await Promise.all([
    readUsageRows(db, filter, { limit, page }),
    readUsageTotals(db, filter),
  ]);

  return {
    summary: { total: totals.requests, totalTokens: totals.totalTokens, modelCount: totals.modelCount },
    rows: listing.rows.map((r) => ({
      id:               r.id,
      createdAt:        r.createdAt,
      model:            r.model,
      promptTokens:     r.promptTokens,
      completionTokens: r.completionTokens,
      totalTokens:      r.totalTokens,
      retries:          r.retries,
      streamed:         r.streamed,
      useCase:          r.useCase,
      metadata:         r.metadata,
      idempotencyKey:   r.idempotencyKey,
      userId:           r.userId,
    })),
    days,
    page,
    limit,
  };
}
