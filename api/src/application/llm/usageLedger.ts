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
 */

import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { llmUsageLog } from '../../infrastructure/database/schema';
import type { LlmUsage } from './LlmProxyService';
import { pricingOfCall } from './callPricing';
import { debitUsageRow, insertedRowId, type UsageCreditRoute } from '../credits/usageCreditDebit';
import { billedCostMillicents, costSourceOf } from './usageCostSource';
import type { ApiCallRecord } from '../apiWallet/apiCallPricing';
import { buildTransactionalDatabase, hasSiblingDatabase, siblingDatabaseOf } from '../../infrastructure/database/connection';
import { clearProviderAuthAlertAfterByoSuccess } from './providerAuthAlerts';
import { providerForVendor } from './llmProviderCatalog';
import { sql, type SQL } from 'drizzle-orm';
import { addUsageToTenantTotals } from './tokenUsage';
import { pickPersistedMetadata } from './usageMetadata';
import { readPipelineAttribution } from './pipelineRouteAttribution';
import { IDEMPOTENCY_KEY_MAX_LENGTH } from '../shared/idempotentReplay';
import { loadTenantProviderRows } from './tenantProviderRows';
import { computeCostMillicents, type UsageSurface } from '@builderforce/spend-contract';
import { COST_LEVER_ARMS_KEY, costLeverArmsStamp } from '../costMetrics/leverArms';
import { triggerOperation } from '../operations/triggerOperation';

/** The cache-tier multipliers and the per-call cost rule (millicents, cache tiers
 *  discounted, 0 for an unpriced model) are the shared cost rule in
 *  `@builderforce/spend-contract` — a device prices its own calls with the same one. */
export { CACHE_CREATION_MULTIPLIER, CACHE_READ_MULTIPLIER, computeCostMillicents } from '@builderforce/spend-contract';

/** Provider batch APIs (Anthropic Message Batches, OpenAI Batch) bill every token tier at
 *  half the synchronous rate. Applied to the catalog price, so the cache multipliers above
 *  still split the discounted input price. */
export const BATCH_PRICE_MULTIPLIER = 0.5;

/** How a call was billed by its provider: the ordinary synchronous rate, or the batch rate. */
type UsagePricingTier = 'standard' | 'batch';

/** The per-token prices a call is billed at for its pricing tier. Pure. */
export function pricingForTier(
  pricing: { prompt: number; completion: number } | undefined,
  tier: UsagePricingTier | null | undefined,
): { prompt: number; completion: number } | undefined {
  if (!pricing || tier !== 'batch') return pricing;
  return { prompt: pricing.prompt * BATCH_PRICE_MULTIPLIER, completion: pricing.completion * BATCH_PRICE_MULTIPLIER };
}

/** Coerce one token count to a non-negative finite integer. Upstream usage SHOULD
 *  be clean, but a vendor/stream edge (a failed turn, a malformed chunk, a synthetic
 *  retry) can surface NaN, Infinity, a negative, or a fractional value — and those
 *  must NEVER reach the billing ledger, where they poison the SUM()-based cost
 *  rollups (a single NaN makes a whole tenant/project total NaN). Floors anything
 *  non-finite or negative to 0; truncates fractions. Identity for a clean integer. */
export function clampTokenCount(n: number | undefined | null): number {
  return Number.isFinite(n) ? Math.max(0, Math.floor(n as number)) : 0;
}

/** Sanitize every token field on a usage record via {@link clampTokenCount}, so the
 *  single ledger writer ({@link recordUsageRow}) and any direct snapshot writer share
 *  ONE clamp. Preserves "cache field absent" (undefined) so an upstream with no cache
 *  breakdown is not misrecorded as an explicit 0. */
export function sanitizeUsage(usage: LlmUsage): LlmUsage {
  return {
    promptTokens:     clampTokenCount(usage.promptTokens),
    completionTokens: clampTokenCount(usage.completionTokens),
    totalTokens:      clampTokenCount(usage.totalTokens),
    ...(usage.cacheReadTokens     != null ? { cacheReadTokens:     clampTokenCount(usage.cacheReadTokens) }     : {}),
    ...(usage.cacheCreationTokens != null ? { cacheCreationTokens: clampTokenCount(usage.cacheCreationTokens) } : {}),
    ...(usage.reasoningTokens     != null ? { reasoningTokens:     clampTokenCount(usage.reasoningTokens) }     : {}),
    // A vendor's billed USD is a money figure, not a count: kept as given when finite and non-negative.
    ...(typeof usage.billedCostUsd === 'number' && Number.isFinite(usage.billedCostUsd) && usage.billedCostUsd >= 0
      ? { billedCostUsd: usage.billedCostUsd } : {}),
  };
}

/** A nullable per-turn measurement (turn index, tool-schema tokens): clamped like a
 *  token count when present, NULL — "not measured" — when absent. */
function clampOptionalCount(n: number | null | undefined): number | null {
  return n == null ? null : clampTokenCount(n);
}

/** Final ledger cost rule: a tenant-funded (BYO) call carries no token cost. */
export function computeRecordedCostMillicents(
  pricing: { prompt: number; completion: number } | undefined,
  usage: LlmUsage,
  byo: boolean,
): number {
  return byo ? 0 : computeCostMillicents(pricing, usage);
}

/**
 * Which agent modality produced a usage row — declared once in
 * `@builderforce/spend-contract` (the BYO exemption that reads it: tokenUsage.ts).
 * Re-exported here so the ledger's callers keep one import.
 */
export { USAGE_SURFACES, isUsageSurface, type UsageSurface } from '@builderforce/spend-contract';

/** Map internal gateway vendor ids to the stable provider ids shown in the BYO
 * integrations UI. */
export function normalizeByoProvider(vendor: string): string {
  // DERIVED, not hand-listed. The old map was a second copy of `byoVendorIdFor`'s
  // inverse and had already drifted from it: `xai-oauth` was missing entirely, so a
  // SuperGrok-funded row was stamped `xai-oauth`, matched no `provider-keys` row, and
  // silently dropped out of the tenant's own integration breakdown. Deriving it from
  // the one catalog means a new provider — or a new OAuth vendor alias — is picked up
  // without a second edit nobody remembers to make.
  //
  // This is provider-level BY DESIGN and it is not the lossy part it used to be:
  // "subscription-funded vs key-funded" is now recoverable from
  // `llm_usage_log.byo_credential_id` → the credential row's `auth_type` (0953),
  // which also survives the case this string cannot express — the same account
  // rotating its key. Overloading one denormalized column to carry both would lose
  // the account identity the moment a key is rotated.
  return providerForVendor(vendor) ?? vendor;
}

/**
 * THE `byoProvider` stamp of a usage row: the normalized provider that served a call the
 * tenant funded with its own key, `null` for a platform-funded call. Every writer of a row
 * derives the column from the proxy result through this, never by inlining the ternary.
 */
export function byoProviderStamp(result: { byoFunded?: boolean; resolvedVendor?: string | null }): string | null {
  return result.byoFunded && result.resolvedVendor ? normalizeByoProvider(result.resolvedVendor) : null;
}

/**
 * Who produced a usage row. Exactly one of the agent dimensions is set in
 * practice:
 *   • agentHostId      → a self-hosted (on-prem) agent host's gateway call.
 *   • cloudAgentRef    → a cloud agent run (ide_agents.id, or null for the
 *                        gateway-default bucket) — paired with executionId.
 *   • (all null)       → a web/SDK/browser call, i.e. not agent-attributed.
 */
/** The chat mode a conversation can be in. Mirrors `brain_chats.mode` (0409);
 *  anything else is recorded as no mode rather than guessed at. */
const CHAT_MODES = new Set(['chat', 'work']);

/**
 * Chat attribution lifted out of the caller-supplied metadata blob.
 *
 * Producers put `{ chatId, mode }` in metadata (brain-embedded's `brainRunStore`
 * writes it); the ledger promotes it to real columns so a per-chat or per-mode
 * spend report is an indexed read. Deliberately forgiving: a metadata blob with
 * no chat, a non-numeric chatId, or an unrecognised mode yields nulls, which is
 * exactly what the old JSON scan produced — the difference is that a row WITH a
 * chat can no longer be missed because its metadata was shaped unexpectedly.
 */
function readChatAttribution(metadata: Record<string, unknown> | null | undefined): {
  chatId: number | null;
  chatMode: 'chat' | 'work' | null;
} {
  if (!metadata || typeof metadata !== 'object') return { chatId: null, chatMode: null };
  const rawId = (metadata as { chatId?: unknown }).chatId;
  const parsedId =
    typeof rawId === 'number' ? rawId
    : typeof rawId === 'string' && /^[0-9]+$/.test(rawId) ? Number(rawId)
    : null;
  const rawMode = (metadata as { mode?: unknown }).mode;
  const mode = typeof rawMode === 'string' && CHAT_MODES.has(rawMode) ? (rawMode as 'chat' | 'work') : null;
  return {
    chatId: parsedId !== null && Number.isSafeInteger(parsedId) && parsedId > 0 ? parsedId : null,
    chatMode: mode,
  };
}

/**
 * What memory did to one usage row (1227). Either reported by the run loop in the
 * `metadata.memory` it already sends with a call (`trimmedTokens`, `recallTokens` —
 * read by {@link readMemoryEffect}), or set by a producer that records an AVOIDED call
 * (`savingsLedger.recordAvoidedCall`). Absent ⇒ memory did nothing on this row.
 */
export interface UsageSavings {
  /** Set only on an avoided call (`calls` = 0): what stood in for the model.
   *  `deterministic` (D7) is a COUNTER row only — zero saved tokens, so no saving is
   *  claimed for it; it exists so "served without a model" can be counted.
   *  `local_model` (PRD 36) is a REAL call (`calls` = 1) served by a model on the
   *  person's machine: the saving is what the same tokens would have cost on the
   *  chat's paid route, priced by the client and passed as `savedCostMillicents`. */
  source?: 'memory_answer' | 'evermind_answer' | 'response_cache' | 'deterministic' | 'local_model' | null;
  savedPromptTokens: number;
  savedCompletionTokens?: number;
  recallPromptTokens?: number;
  estimated: boolean;
}

/**
 * The run loop's per-call memory figures, lifted out of the caller-supplied metadata —
 * the same forgiving promotion `readChatAttribution` does for the chat: anything absent,
 * non-numeric or negative reads as nothing.
 */
function readMemoryEffect(metadata: Record<string, unknown> | null | undefined): UsageSavings | null {
  const m = metadata && typeof metadata === 'object' ? (metadata as { memory?: unknown }).memory : null;
  if (!m || typeof m !== 'object') return null;
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const trimmed = num((m as { trimmedTokens?: unknown }).trimmedTokens);
  const recall = num((m as { recallTokens?: unknown }).recallTokens);
  if (trimmed === 0 && recall === 0) return null;
  // Both are character estimates — the loop never sees the provider's tokenizer.
  return { savedPromptTokens: trimmed, recallPromptTokens: recall, estimated: true };
}

/** NET list-price value of a row's savings, in millicents: what the saved tokens would
 *  have cost minus what recall added. Zero when the model has no catalog price. */
function computeSavedCostMillicents(
  pricing: { prompt: number; completion: number } | undefined,
  savings: UsageSavings | null,
): number {
  if (!pricing || !savings) return 0;
  const saved = computeCostMillicents(pricing, {
    promptTokens: savings.savedPromptTokens,
    completionTokens: savings.savedCompletionTokens ?? 0,
    totalTokens: savings.savedPromptTokens + (savings.savedCompletionTokens ?? 0),
  });
  const overhead = computeCostMillicents(pricing, {
    promptTokens: savings.recallPromptTokens ?? 0,
    completionTokens: 0,
    totalTokens: savings.recallPromptTokens ?? 0,
  });
  return saved - overhead;
}

interface UsageAttribution {
  agentHostId?: number | null;
  cloudAgentRef?: string | null;
  executionId?: number | null;
  /** Ticket (task) the spend is attributed to (0104) — the finest grain; rolls
   *  up ticket → project → account. */
  taskId?: number | null;
  /** Project the spend is attributed to (0103) — rolls up project → account. */
  projectId?: number | null;
  /** Call-purpose role this call resolved as, when the producer knew it (1167) —
   *  e.g. a cloud run's `spawn_agent` delegation. Most callers omit it; absent is
   *  recorded as null, not guessed. */
  role?: string | null;
}

export interface RecordUsageRow {
  tenantId: number;
  userId: string | null;
  llmProduct: string;
  model: string;
  retries?: number;
  streamed?: boolean;
  usage: LlmUsage;
  metadata?: Record<string, unknown> | null;
  idempotencyKey?: string | null;
  useCase?: string | null;
  tenantApiKeyId?: string | null;
  attribution?: UsageAttribution | null;
  /** Links this usage row to its `llm_traces.trace_id` for billing→trace pivot [1299]. */
  traceId?: string | null;
  /** True when the call resolved via the funded paid-overflow path (premium
   *  fallback / backstop on Builderforce's key, not a plan-pool model). See isPaidOverflowModel. */
  paidOverflow?: boolean | null;
  /** Did this row run on a PREMIUM (any-paid-OpenRouter) model the tenant pinned?
   *  A real column (0952). Distinct from `paidOverflow`, which flags spend WE fund;
   *  this flags spend the tenant ran up on the metered long tail. */
  premium?: boolean | null;
  /** The AI-credit hold the gateway placed before this paid call; `debitUsageRow`
   *  settles against it and releases the rest. Absent for a call that held nothing. */
  creditHoldId?: string | null;
  /** How the gateway routed/metered the call (Auto route, unmetered caller) — what
   *  the row alone cannot say; read by the credit debit. */
  creditRoute?: UsageCreditRoute | null;
  /** Set on a `bfk_*` API-key call: the gate's facts (hold, volume tier, baseline, outcome). The row is
   *  then charged to the `api_usd` wallet instead of the credits wallet (`apiWallet/apiUsageDebit.ts`). */
  apiCall?: ApiCallRecord | null;
  /** True when the tenant's OWN provider credential (BYO key / connected
   *  subscription) served the call. Forces `cost_usd_millicents = 0` (the
   *  platform paid nothing) and, combined with an on-prem/VSIX `surface`, exempts
   *  the row from the plan token allowance. See tokenUsage.ts. */
  byo?: boolean | null;
  /** Stable connected-provider id when `byo` is true. This is deliberately
   *  separate from `model`: one credential can serve many models. */
  byoProvider?: string | null;
  /** Which modality produced the row — drives the BYO metering exemption.
   *  Defaults to 'web' when unset. */
  surface?: UsageSurface | null;
  /** How many LLM calls this row stands for. 1 for an ordinary call; 0 for an AVOIDED
   *  call (`savings.source` set) — so request counts never include a call that did not
   *  happen. The rollup is the only other writer of a value above 1. */
  calls?: number;
  /** What memory did on this row. Defaults to the run loop's `metadata.memory`. */
  savings?: UsageSavings | null;
  /** 1-based position of this call within its run's loop (migration 1253 / 0019) —
   *  null for a call outside a turn loop. */
  turnIndex?: number | null;
  /** ESTIMATED tokens the advertised tool schemas cost on this call (chars/4 over the
   *  serialized `tools`) — null when the producer did not measure it. */
  toolSchemaTokens?: number | null;
  /** Which entry point ran the call (PRD 35 §8.2): vscode | web | rovr | canvas | on-prem |
   *  cloud. A telemetry label only — never branched on, never a billing input. */
  entryPoint?: string | null;
  /** How the provider billed the call. `batch` = a provider batch API (D6), priced at
   *  {@link BATCH_PRICE_MULTIPLIER} and stamped `metadata.pricingTier`. Absent = standard. */
  pricingTier?: UsagePricingTier | null;
  /** The saving's NET value as its producer stamped it, written verbatim instead of
   *  pricing `savings` against the catalog — for a row the catalog cannot price (a
   *  local model's counterfactual, priced by the client at list; PRD 36). */
  savedCostMillicents?: number | null;
  /** When the call happened, for a row reported after the fact (a synced client
   *  call, already clamped to now by the importer). Absent = now. */
  createdAt?: Date | null;
  /** The row's REAL vendor cost in millicents, for a producer that is not priced by tokens
   *  (image, video, voice: see `application/credits/mediaCost.ts`). Used verbatim instead
   *  of pricing `usage`; those rows log zero tokens and carry only this. */
  costUsdMillicentsOverride?: number;
}

/** Minimal shape of a ProxyResult this helper needs — avoids importing the full type.
 *  Must carry the BYO provenance fields: narrowing them away silently prices a
 *  tenant's own-key call against the catalog and bills them for it. */
interface ProxyUsageResult {
  usage?: LlmUsage;
  resolvedModel?: string;
  /** Authoritative gateway trace id stamped by `complete()`. */
  traceId?: string;
  byoFunded?: boolean;
  resolvedVendor?: string;
}

/**
 * Resolve the database that owns the usage ledger. Production isolates
 * `llm_usage_log` in the transactional database; local/test environments keep it
 * in the application database. Readers and writers must use this same boundary or
 * a scored cloud run is incorrectly attributed to the `unknown` model.
 */
export function resolveUsageDatabase(
  env: Env,
  db: Db,
  buildTransactional: (env: Env) => Db = buildTransactionalDatabase,
): Db {
  return hasSiblingDatabase(env, 'operational') ? buildTransactional(env) : db;
}

/**
 * The usage-ledger database for a reader that holds only the core handle.
 *
 * Lenses several calls deep (finance, metric registry, forecasts, reports) receive a
 * `Db` and no `env`; the handle remembers the env it was built from, so they resolve
 * the same boundary as `resolveUsageDatabase` without threading `env` through every
 * caller. A handle that was not built by `buildDatabase` (a test double, or a handle
 * that is already the usage database) resolves to itself, which is also what a
 * single-database environment gets.
 */
export function usageDatabaseOf(db: Db): Db {
  return siblingDatabaseOf(db, 'operational');
}

/**
 * HOW MANY LLM CALLS a set of `llm_usage_log` rows represents.
 *
 * THE ONE expression for that question, and it must be used everywhere the answer is
 * shown — a usage panel's "requests", a per-model breakdown, an interaction count, a
 * per-key summary. `COUNT(*)` was the obvious spelling and is now WRONG: past
 * `LLM_USAGE_ROLLUP_AFTER_DAYS` the grain rollup folds a day of calls into one row per
 * dimension set, so a row can stand for hundreds of calls and `calls` is where that
 * number went. Every summed quantity beside it (tokens, cache tiers, cost, retries) is
 * summed by the fold and therefore needs no equivalent; the row count is the only
 * casualty, so it is the only thing that needs a shared primitive.
 *
 * `COALESCE` rather than trusting the NOT NULL default, so the expression is still
 * correct against a database where migration 1180/0012 has not landed yet — a reader
 * deployed ahead of its migration reports real counts instead of zeroes.
 *
 * Pass the alias when the query names the table something else (`u`, `l`, a CTE).
 * `npm run check:usage-counts` fails any query that counts these rows another way.
 */
export function usageRequestCount(alias?: string): SQL<number> {
  const column = alias ? sql.raw(`${alias}.calls`) : sql`${llmUsageLog.calls}`;
  return sql<number>`COALESCE(SUM(${column}), 0)::int`;
}

/** The same count as a raw SQL FRAGMENT, for the hand-written statements that never
 *  reference the Drizzle table. Identical semantics — one definition, two spellings of
 *  the call site, so a raw query cannot drift from the typed one. */
export function usageRequestCountSql(alias?: string): string {
  return `COALESCE(SUM(${alias ? `${alias}.calls` : 'calls'}), 0)::int`;
}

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
    costSource:          costSourceOf(row, pricing !== undefined || hasCostOverride, !hasCostOverride && billedMillicents !== null),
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
