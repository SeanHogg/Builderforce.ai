/**
 * Pure builder for the data payload the Usage tab's "AI Analyze" button ships to
 * the gateway. No React / network — unit-tested in `usageAiSummary.test.ts`.
 */

import type { LlmModelStatus, LlmUsageStats, VendorId } from '@/lib/adminApi';

/** The slice of the admin health snapshot the analysis needs: the live model catalog. */
export interface UsageAiCatalogSource {
  llm: { free: ReadonlyArray<LlmModelStatus>; pro: ReadonlyArray<LlmModelStatus> };
}

// Each catalog entry carries its `vendor`, which lets us resolve the editable file
// path here rather than asking the AI to apply prefix-rules.
const VENDOR_FILE: Record<VendorId, string> = {
  openrouter: 'api/src/application/llm/vendors/openrouter.ts',
  cerebras:   'api/src/application/llm/vendors/cerebras.ts',
  nvidia:     'api/src/application/llm/vendors/nvidia.ts',
  ollama:     'api/src/application/llm/vendors/ollama.ts',
};

const VENDOR_PREFIXES = ['cerebras/', 'nvidia/', 'nim/', 'ollama/'];

const NOTE_UNIFORM =
  'Failover counts are near-uniform across models — the cascade walked the full pool on most failed requests, so failureRate is set to null for every model. REORDER_CATALOG and REMOVE_FROM_CATALOG are NOT legal in this state because there is no per-model failure signal. Only TUNE_COOLDOWN, TUNE_PREFERRED, and SWAP_FALLBACK may be recommended.';
const NOTE_VARIED =
  'Failover counts vary across models — byModel[].failureRate is the per-model quality signal. byModel[].avgCascadeDepth is a rescue-depth signal (HIGH = this model rescued the cascade often, which is GOOD) and MUST NOT be used as a failure signal.';

/**
 * Callers can address Cerebras/NVIDIA/Ollama with or without the vendor prefix.
 * Strip the prefix only when the stripped form is in the catalog — otherwise it is
 * an openrouter-style id that legitimately keeps its prefix.
 */
export function stripVendorPrefix(id: string, catalogIds: ReadonlySet<string>): string {
  for (const p of VENDOR_PREFIXES) {
    if (id.startsWith(p)) {
      const stripped = id.slice(p.length);
      if (catalogIds.has(stripped)) return stripped;
    }
  }
  return id;
}

/**
 * Failover-artifact detection — if most rows share the same count, the cascade is
 * just walking the whole pool uniformly and `failovers[].count` is not a per-model
 * quality signal (so no meaningful per-model failureRate can be computed).
 */
export function failoverUniformity(failovers: ReadonlyArray<{ count: number }>): {
  cv: number;
  uniformFailoverArtifact: boolean;
} {
  const counts = failovers.map((f) => f.count);
  const mean = counts.length > 0 ? counts.reduce((s, n) => s + n, 0) / counts.length : 0;
  const variance = counts.length > 0 ? counts.reduce((s, n) => s + (n - mean) ** 2, 0) / counts.length : 0;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  return { cv, uniformFailoverArtifact: counts.length >= 5 && cv < 0.15 };
}

interface MergedModel {
  model: string;
  requests: number;
  retries: number;
  streamed: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

/** Merge duplicate upstream models (with / without vendor prefix) so none is double-counted. */
function mergeByModel(usage: LlmUsageStats, catalogIds: ReadonlySet<string>): Map<string, MergedModel> {
  const merged = new Map<string, MergedModel>();
  for (const m of usage.byModel) {
    const key = stripVendorPrefix(m.model, catalogIds);
    const prev = merged.get(key);
    if (prev) {
      prev.requests += m.requests;
      prev.retries += m.retries;
      prev.streamed += m.streamed_requests;
      prev.promptTokens += m.prompt_tokens;
      prev.completionTokens += m.completion_tokens;
      prev.totalTokens += m.total_tokens;
    } else {
      merged.set(key, {
        model: key,
        requests: m.requests,
        retries: m.retries,
        streamed: m.streamed_requests,
        promptTokens: m.prompt_tokens,
        completionTokens: m.completion_tokens,
        totalTokens: m.total_tokens,
      });
    }
  }
  return merged;
}

/** Build the JSON summary object the model analyses (catalog, per-model quality signals, data quality). */
export function buildUsageAiSummary(usage: LlmUsageStats, health: UsageAiCatalogSource) {
  // Pull the real catalog so the AI can't invent model ids and we can verify
  // "already at position 0" claims.
  const enrichCatalog = (rows: ReadonlyArray<LlmModelStatus>) =>
    rows.map((m, i) => ({ position: i, model: m.model, vendor: m.vendor, vendorFile: VENDOR_FILE[m.vendor] }));
  const catalog = { free: enrichCatalog(health.llm.free), pro: enrichCatalog(health.llm.pro) };
  const catalogIds = new Set<string>([
    ...health.llm.free.map((m) => m.model),
    ...health.llm.pro.map((m) => m.model),
  ]);

  const mergedByModel = mergeByModel(usage, catalogIds);
  const { cv, uniformFailoverArtifact } = failoverUniformity(usage.failovers);

  // failureRate = failedAttempts / (failedAttempts + successfulAnswers), with the
  // failover-row model id normalised like byModel rows. Null when the failover
  // counts are a uniform-cascade-walk artifact (the numerator is noise).
  const failedByModel = new Map<string, number>();
  for (const f of usage.failovers) {
    const key = stripVendorPrefix(f.model, catalogIds);
    failedByModel.set(key, (failedByModel.get(key) ?? 0) + f.count);
  }
  // IMPORTANT: do NOT spread `m` — the raw `retries` and other unnormalized counts
  // let the AI compute its own (wrong) ratios and bypass our pre-computed quality
  // signals. Explicit field list only.
  const byModel = [...mergedByModel.values()]
    .sort((a, b) => b.requests - a.requests)
    .map((m) => {
      const failedAttempts = failedByModel.get(m.model) ?? 0;
      const totalAttempts = failedAttempts + m.requests;
      return {
        model: m.model,
        // Requests this model successfully answered (winning row in llm_usage_log).
        successfulAnswers: m.requests,
        // Cascade-attempted-and-failed count derived from the failovers table.
        failedAttempts,
        totalAttempts,
        failureRate: uniformFailoverArtifact || totalAttempts === 0
          ? null
          : Number((failedAttempts / totalAttempts).toFixed(3)),
        // Average count of OTHER models that failed before this one answered. High =
        // this model rescues the cascade often — a GOOD trait, not a failure signal.
        avgCascadeDepth: m.requests > 0 ? Number((m.retries / m.requests).toFixed(2)) : 0,
        streamedAnswers: m.streamed,
        promptTokens: m.promptTokens,
        completionTokens: m.completionTokens,
        totalTokens: m.totalTokens,
        inCatalog: catalogIds.has(m.model),
        lowSample: m.requests < 5,
      };
    });

  // Use the windowed sum from byModel — `usage.totals` is lifetime (known gap), and
  // lifetime totals would under-trigger the small-sample gate.
  const windowedRequests = byModel.reduce((s, m) => s + m.successfulAnswers, 0);
  const dataQuality = {
    totalRequests: windowedRequests,
    smallSample: windowedRequests < 50,
    uniformFailoverArtifact,
    coefficientOfVariation: Number(cv.toFixed(3)),
    note: uniformFailoverArtifact ? NOTE_UNIFORM : NOTE_VARIED,
  };

  return {
    windowDays: usage.days,
    totals: usage.totals,
    dataQuality,
    byModel,
    failovers: usage.failovers,
    dailyTrend: usage.daily.slice(-14),
    catalog,
  };
}

/** User message carrying the summary JSON. */
export function buildUsageAiUserPrompt(summary: ReturnType<typeof buildUsageAiSummary>): string {
  return (
    'Usage data (JSON):\n```json\n' +
    JSON.stringify(summary, null, 2) +
    '\n```\nProduce the Claude Code prompt now, following the OUTPUT CONTRACT exactly.'
  );
}
