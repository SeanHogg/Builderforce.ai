/**
 * The shapes a usage-ledger write takes — carved out of `usageLedger`. Types only.
 */
import type { LlmUsage } from './LlmProxyService';
import type { UsageCreditRoute } from '../credits/usageCreditDebit';
import type { ApiCallRecord } from '../apiWallet/apiCallPricing';
import type { UsageSurface } from '@builderforce/spend-contract';
import type { UsagePricingTier } from './usagePricingRules';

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

export interface UsageAttribution {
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
export interface ProxyUsageResult {
  usage?: LlmUsage;
  resolvedModel?: string;
  /** Authoritative gateway trace id stamped by `complete()`. */
  traceId?: string;
  byoFunded?: boolean;
  resolvedVendor?: string;
}
