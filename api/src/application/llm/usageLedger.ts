import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Canonical writer for `llm_usage_log` — the single insert site shared by every
 * usage-producing surface (the gateway chat/image routes via `logUsage`, and the
 * cloud-agent execution loop via `recordCloudUsage`).
 *
 * Before this existed, the gateway route logged usage one way and cloud runs
 * recorded only to `usage_snapshots`, so the billing ledger and the agent-usage
 * ledger were disjoint and could not be reconciled or split by cloud-vs-on-prem.
 * Centralizing the insert + the attribution dimensions (agent_host_id /
 * cloud_agent_ref / execution_id, added in migration 0096) fixes that: every row
 * now carries who produced it, so a single query can break tokens (and derived
 * cost) down by ON-PREM vs CLOUD vs WEB.
 *
 * The pure helpers live in their own modules and are re-exported here so every importer
 * keeps one path: `usageTokenSanitize`, `usagePricingRules`, `usageRowTypes`,
 * `usageRowPromotion`, `usageDatabase`.
 */

import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { llmUsageLog } from '../../infrastructure/database/schema';
import { pricingOfCall } from './callPricing';
import { debitUsageRow, insertedRowId } from '../credits/usageCreditDebit';
import { billedCostMillicents, costSourceOf } from './usageCostSource';
import { clearProviderAuthAlertAfterByoSuccess } from './providerAuthAlerts';
import { sql } from 'drizzle-orm';
import { addUsageToTenantTotals } from './tokenUsage';
import { pickPersistedMetadata } from './usageMetadata';
import { readPipelineAttribution } from './pipelineRouteAttribution';
import { IDEMPOTENCY_KEY_MAX_LENGTH } from '../shared/idempotentReplay';
import { loadTenantProviderRows } from './tenantProviderRows';
import type { UsageSurface } from '@builderforce/spend-contract';
import { COST_LEVER_ARMS_KEY, costLeverArmsStamp } from '../costMetrics/leverArms';
import { triggerOperation } from '../operations/triggerOperation';
import { clampTokenCount, sanitizeUsage, clampOptionalCount } from './usageTokenSanitize';
import { pricingForTier, computeRecordedCostMillicents, computeSavedCostMillicents } from './usagePricingRules';
import { byoProviderStamp, readChatAttribution, readMemoryEffect } from './usageRowPromotion';
import { resolveUsageDatabase } from './usageDatabase';
import type { UsageAttribution, RecordUsageRow, ProxyUsageResult } from './usageRowTypes';

export { CACHE_CREATION_MULTIPLIER, CACHE_READ_MULTIPLIER, computeCostMillicents, BATCH_PRICE_MULTIPLIER, pricingForTier, computeRecordedCostMillicents } from './usagePricingRules';
export { clampTokenCount, sanitizeUsage } from './usageTokenSanitize';
export { normalizeByoProvider, byoProviderStamp } from './usageRowPromotion';
export { resolveUsageDatabase, usageDatabaseOf, usageRequestCount, usageRequestCountSql } from './usageDatabase';
export type { UsageSavings, RecordUsageRow } from './usageRowTypes';

/**
 * Which agent modality produced a usage row — declared once in
 * `@builderforce/spend-contract` (the BYO exemption that reads it: tokenUsage.ts).
 * Re-exported here so the ledger's callers keep one import.
 */
export { USAGE_SURFACES, isUsageSurface, type UsageSurface } from '@builderforce/spend-contract';

/**
 * Record usage for an internal `ideProxy(...).complete()` caller (brain, QA gen,
 * repo analysis, security review, IDE chat, …) that would otherwise bypass the
 * ledger entirely. No-ops when the call produced no usage (error / stream).
 * These are system/tenant calls, not agent-host or cloud-agent runs, so they
 * carry no agent attribution unless the caller passes one. Best-effort.
 */
export async function recordProxyUsage(
  db: Db,
  env: Env,
  opts: {
    tenantId: number;
    userId?: string | null;
    useCase: string;
    result: ProxyUsageResult;
    llmProduct?: string;
    attribution?: UsageAttribution | null;
    surface?: UsageSurface | null;
    /** The diagnostic trace this call wrote, so an internal-caller usage row can
     *  pivot to its `llm_traces` row exactly like the gateway chat path does
     *  [1299]. Falls back to the id `complete()` stamped on the result. */
    traceId?: string | null;
  },
): Promise<void> {
  if (!opts.result.usage) return;
  const byo = opts.result.byoFunded ?? false;
  await recordUsageRow(db, env, {
    tenantId:   opts.tenantId,
    userId:     opts.userId ?? null,
    traceId:    opts.traceId ?? opts.result.traceId ?? null,
    llmProduct: opts.llmProduct ?? 'builderforceLLM',
    model:      opts.result.resolvedModel ?? 'unknown',
    usage:      opts.result.usage,
    useCase:    opts.useCase,
    attribution: opts.attribution ?? null,
    byo,
    byoProvider: byoProviderStamp(opts.result),
    surface:    opts.surface ?? null,
  });
}

/** Insert one usage row, stamping an authoritative cost priced from the catalog.
 *  Best-effort — never throws (logging must not fail a run). */
/**
 * The surrogate id of the credential INSTANCE currently serving `provider` for this
 * tenant (0953), or `null` when nothing is connected.
 *
 * Read at the usage-write boundary rather than threaded through the proxy: every
 * producer already arrives here with (tenant, provider), and none of them carries a
 * credential id. Read from the cached tenant provider rows — the value changes only on a rotation, and the
 * worst case of a stale read is one row attributed to the key that was live seconds
 * earlier, which is a rounding error against the alternative of a query on every
 * logged call.
 *
 * Degrades to `null` on any failure: a usage row missing its credential id is a
 * slightly less specific record; a usage row that failed to write is lost revenue.
 */
async function resolveByoCredentialId(
  env: Env,
  tenantId: number,
  provider: string,
): Promise<string | null> {
  try {
    // The tenant's cached provider rows (one read shared with credential resolution) —
    // invalidated on every key write, so a rotation's new id is seen immediately.
    return (await loadTenantProviderRows(env, tenantId)).find((r) => r.provider === provider)?.id ?? null;
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/usageLedger.ts', operation: 'resolveByoCredentialId' });
    return null;
  }
}

/**
 * The idempotency-key prefix of a usage row a device reported through sync (PRD 36.4).
 * A partial unique index (migrations 1275 / transactional 0022) holds one row per key,
 * because the sync push commits to another database and a retry re-sends what landed.
 *
 * RESERVED. A gateway caller's `Idempotency-Key` is client-chosen, so only the sync
 * importer (`writeUsageRow(…, { syncImport: true })`) may store this prefix; on any other
 * write it is dropped. Otherwise a caller could send it on every call and have each row
 * after the first swallowed by the index — served, never billed.
 */
export const SYNC_USAGE_IDEMPOTENCY_PREFIX = 'sync-usage:';

const isSyncUsageKey = (key: string | null | undefined): key is string =>
  typeof key === 'string' && key.startsWith(SYNC_USAGE_IDEMPOTENCY_PREFIX);

/**
 * The key a row is stored under. A key the column cannot hold, or a reserved sync key on
 * a write that is not the sync importer's, is dropped rather than failing the insert —
 * a usage row is never lost over its key.
 */
export function storedIdempotencyKey(key: string | null | undefined, syncImport: boolean): string | null {
  if (typeof key !== 'string' || key.length === 0 || key.length > IDEMPOTENCY_KEY_MAX_LENGTH) return null;
  return isSyncUsageKey(key) === syncImport ? key : null;
}

/** The request path's writer: usage logging must never fail the request it records. */
export async function recordUsageRow(db: Db, env: Env, row: RecordUsageRow): Promise<void> {
  try {
    await writeUsageRow(db, env, row);
    // The usage write is the only thing that can cross a spend threshold; the operation throttles itself (`minIntervalMs`).
    void triggerOperation(env, undefined, 'cost-alerts');
  } catch (error) { /* never let usage logging fail the request */
    reportCaughtError(error, { source: "application/llm/usageLedger.ts", operation: "recordUsageRow" });
  }
}

/**
 * The ONE canonical usage write. Throws on failure — for a caller that must know the row
 * landed (the sync importer answers a failed write as retryable, never as applied).
 * With `syncImport`, the row's key must be a sync key and is held to one row: false
 * when it already exists — nothing is written and the tenant totals do not move.
 */
export async function writeUsageRow(
  db: Db,
  env: Env,
  row: RecordUsageRow,
  opts: { syncImport?: boolean } = {},
): Promise<boolean> {
  const syncImport = opts.syncImport === true;
  const idempotencyKey = storedIdempotencyKey(row.idempotencyKey, syncImport);
  if (syncImport && idempotencyKey === null) throw new Error('A synced usage row needs its sync idempotency key');
  const usageDb = resolveUsageDatabase(env, db);
  // Clamp tokens ONCE at the canonical write boundary so neither the cost price
  // nor the persisted columns can carry a NaN/negative/fractional from a bad
  // upstream turn — every usage producer (gateway + cloud) funnels through here.
  const usage = sanitizeUsage(row.usage);

  // Price the call at write time so billing sums a recorded column instead of re-pricing
  // against a moving catalog (an L1+KV cached read). BYO rows cost zero in tokens. a
  // What memory did on this row — an avoided call's figures, or the loop's per-call
  // compaction / recall numbers carried in the metadata it already sends.
  const savings = row.savings ?? readMemoryEffect(row.metadata);
  let pricing: { prompt: number; completion: number } | undefined;
  // A BYO row is still priced when it carries savings: they are valued at LIST, since
  // the person's own key would have paid for the tokens memory kept off the call.
  if (!row.byo || savings) {
    // The router's own lookup (`priceForUsage`): tiered at this call's size, `openrouter/`
    // and `direct/` ids resolved, for a platform row as for a BYO one. An unreadable book
    // is reported and the row is flagged `unpriced` below.
    pricing = await pricingOfCall(env, row.model, usage, 'writeUsageRow.pricing');
  }
  // A batch-API call is billed at the batch rate; savings below stay valued at list.
  const hasCostOverride = row.costUsdMillicentsOverride != null && Number.isFinite(row.costUsdMillicentsOverride);
  // The vendor's own BILLED figure (OpenRouter `usage.cost`), when it reported one for a call we paid
  // for, beats the catalog estimate: it is what the vendor actually invoiced us.
  const billedMillicents = billedCostMillicents(usage, row.byo === true);
  const costUsdMillicents = hasCostOverride
    ? Math.max(0, Math.round(row.costUsdMillicentsOverride as number))
    : billedMillicents !== null
      ? billedMillicents
      : computeRecordedCostMillicents(
        pricingForTier(pricing, row.pricingTier),
        usage,
        row.byo === true,
      );
  const costSource = costSourceOf(row, pricing !== undefined || hasCostOverride, !hasCostOverride && billedMillicents !== null);
  const savedCostUsdMillicents = row.savedCostMillicents != null && Number.isFinite(row.savedCostMillicents)
    ? Math.round(row.savedCostMillicents)
    : computeSavedCostMillicents(pricing, savings);
  // Only the non-denied, size-bounded keys are PERSISTED (see usageMetadata) — the raw caller bag held
  // guest prompt text and was the bulk of this table's size. `savings` above already read
  // the full bag.
  const keptMetadata = pickPersistedMetadata(row.metadata);
  // The cost-lever arms this tenant was in when the row was written — A4's control
  // group. Stamped here, the single writer, so every surface carries it; added AFTER
  // the persistence filter so a caller cannot spoof its own arm, and bounded by
  // construction (partial-rollout lever ids only — see costLeverArmsStamp).
  const leverArms = costLeverArmsStamp(env, row.tenantId);
  const armed: Record<string, unknown> | null = leverArms
    ? { ...(keptMetadata ?? {}), [COST_LEVER_ARMS_KEY]: leverArms }
    : keptMetadata;
  // The pricing tier is the writer's fact, stamped after the filter like the arms, so
  // an invoice line can say why the row costs half.
  const metadata: Record<string, unknown> | null = row.pricingTier === 'batch'
    ? { ...(armed ?? {}), pricingTier: 'batch' }
    : armed;
  // Chat attribution is promoted OUT of metadata into real columns (0934) so
  // per-chat/per-mode spend is an indexed read rather than a JSON scan that
  // silently drops every row whose metadata is absent or not an object. It stays
  // in metadata as well — the SDK's billing trace-back contract reads it there.
  const chatAttribution = readChatAttribution(metadata);
  // The run's pipeline route + router score (1277), promoted the same way.
  const pipelineAttribution = readPipelineAttribution(metadata);
  // WHICH key instance paid (0953). Resolved here — the single write boundary —
  // rather than threaded through the proxy, because every producer already reaches
  // this function with the two facts it needs (tenant + the provider we stamped)
  // and none of them would otherwise carry a credential id. Served from the cached
  // tenant provider rows (shared with credential resolution, invalidated on every key
  // write), so a warm BYO row costs no statement; a platform-funded row costs nothing.
  const byoCredentialId = row.byo && row.byoProvider && row.tenantId != null
    ? await resolveByoCredentialId(env, row.tenantId, row.byoProvider)
    : null;

  const insert = usageDb.insert(llmUsageLog).values({
    tenantId:            row.tenantId,
    userId:              row.userId,
    llmProduct:          row.llmProduct,
    model:               row.model,
    promptTokens:        usage.promptTokens,
    completionTokens:    usage.completionTokens,
    totalTokens:         usage.totalTokens,
    cacheReadTokens:     usage.cacheReadTokens     ?? 0,
    cacheCreationTokens: usage.cacheCreationTokens ?? 0,
    // NULL, not 0, when the vendor reports no reasoning split (Anthropic) — so the
    // reasoning share is computed only over rows that could have reported one.
    reasoningTokens:     usage.reasoningTokens ?? null,
    turnIndex:           clampOptionalCount(row.turnIndex),
    toolSchemaTokens:    clampOptionalCount(row.toolSchemaTokens),
    entryPoint:          row.entryPoint ?? null,
    retries:             row.retries ?? 0,
    streamed:            row.streamed ?? false,
    metadata:            metadata ?? null,
    chatId:              chatAttribution.chatId,
    chatMode:            chatAttribution.chatMode,
    pipelineRoute:       pipelineAttribution.pipelineRoute,
    routeScore:          pipelineAttribution.routeScore,
    idempotencyKey,
    useCase:             row.useCase ?? null,
    tenantApiKeyId:      row.tenantApiKeyId ?? null,
    agentHostId:         row.attribution?.agentHostId ?? null,
    cloudAgentRef:       row.attribution?.cloudAgentRef ?? null,
    executionId:         row.attribution?.executionId ?? null,
    taskId:              row.attribution?.taskId ?? null,
    projectId:           row.attribution?.projectId ?? null,
    role:                row.attribution?.role ?? null,
    costUsdMillicents,
    costSource,
    // Auto's free route, as the gateway chose it — read back by the per-message credits (`auto`).
    autoRouted:          row.creditRoute?.freeRoute ?? null,
    traceId:             row.traceId ?? null,
    paidOverflow:       row.paidOverflow ?? false,
    premium:             row.premium ?? false,
    byo:                 row.byo ?? false,
    byoProvider:         row.byo ? (row.byoProvider ?? null) : null,
    byoCredentialId,
    surface:             row.surface ?? 'web',
    calls:               row.calls ?? 1,
    savingsSource:          savings?.source ?? null,
    savingsEstimated:       savings?.estimated ?? false,
    savedPromptTokens:      clampTokenCount(savings?.savedPromptTokens ?? 0),
    savedCompletionTokens:  clampTokenCount(savings?.savedCompletionTokens ?? 0),
    recallPromptTokens:     clampTokenCount(savings?.recallPromptTokens ?? 0),
    savedCostUsdMillicents,
    ...(row.createdAt ? { createdAt: row.createdAt } : {}),
  });
  let usageRowId: string | number | null = null;
  if (syncImport) {
    const written = await insert.onConflictDoNothing({
      target: [llmUsageLog.tenantId, llmUsageLog.idempotencyKey],
      // Restates the partial index's predicate (`check:conflict-targets`).
      where: sql`${llmUsageLog.idempotencyKey} LIKE 'sync-usage:%'`,
    }).returning({ id: llmUsageLog.id });
    if (written.length === 0) return false;
  } else {
    // A handle without `returning` (a minimal test double) still resolves to its rows.
    usageRowId = insertedRowId(typeof insert.returning === 'function'
      ? await insert.returning({ id: llmUsageLog.id })
      : await insert);
  }

  // The row is written. What follows is derived from it, so a failure here is reported,
  // never thrown: a caller that retries a "failed" write would find the row already there
  // and skip these steps for good. A device-synced row was funded on the device: no debit.
  if (usageRowId !== null) await debitUsageRow(db, env, usageRowId, { ...row, usage }, costUsdMillicents);
  try {
    // Keep the cached cap totals exact between loads (see tokenUsage).
    await addUsageToTenantTotals(env, row.tenantId, {
      llmProduct: row.llmProduct,
      totalTokens: usage.totalTokens,
      cacheReadTokens: usage.cacheReadTokens ?? 0,
      cacheCreationTokens: usage.cacheCreationTokens ?? 0,
      byo: row.byo ?? false,
      surface: row.surface ?? 'web',
      // The same facts the row was written with, so the increment applies the operator-free rule exactly.
      costUsdMillicents,
      costSource,
      paidOverflow: row.paidOverflow ?? false,
      premium: row.premium ?? false,
    });

    // A successful own-account completion is stronger health evidence than yesterday's
    // capacity alert. This is what makes rolling/session limits recover automatically:
    // cooldown opens a half-open retry, the provider serves it, and the stale warning is
    // retired immediately instead of lingering until the daily probe or a manual Test.
    // Not for a synced row: a device's own call used the device's key, not the
    // workspace's connected one, and says nothing about its health.
    if (row.byo && row.byoProvider && !syncImport) {
      await clearProviderAuthAlertAfterByoSuccess(env, row.tenantId, row.byoProvider);
    }
  } catch (error) {
    reportCaughtError(error, { source: "application/llm/usageLedger.ts", operation: "writeUsageRow.afterInsert" });
  }
  return true;
}
