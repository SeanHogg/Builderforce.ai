/**
 * The account half of the "Copy diagnostics" report (split out of `chatDiagnostics.ts`, which re-exports the public names here):
 * model funding classification, the token-allowance thresholds, and the meter / spend line formatters.
 */
import { localRuntime, parseLocalModelRef } from '@seanhogg/builderforce-local-inference';
import { formatBytes } from '@builderforce/format-bytes';
import type { SpendSavingsSummary } from './spendSavings';
import type { ChatDiagnosticsAccount, ChatDiagnosticsMeter } from './chatDiagnosticsTypes';
import { isProjectEvermindRef, isTenantModelRef } from '@builderforce/model-artifact';

/**
 * WHICH purse funds a model, as a machine key: `auto` (no pin — the gateway routes per
 * turn), `evermind` (the project's own learned head), `byo:<vendor>` (the tenant's own
 * connected account), `plan` (in the plan pool, included), or `premium` (metered at
 * cost + per-request fee).
 *
 * ONE decision, two consumers: the chat header renders a localized sentence from it and
 * the diagnostics report records it. Kept here (not in a UI file) so the sentence a user
 * READS and the key a support report SHOWS can never disagree.
 */
export function classifyModelFunding(
  model: string | null | undefined,
  surface: { data?: Array<{ id?: string }>; byo?: { models?: Array<{ id?: string; vendor?: string }> } } | null | undefined,
): string {
  if (!model) return 'auto';
  const local = parseLocalModelRef(model);
  if (local && localRuntime(local.provider).onDevice) return 'local';
  // A `project_evermind:<id>` pin is a plan FEATURE — the gateway expands it to the
  // project's current learned head — not a catalog model. It is in no pool, so the
  // fall-through below used to call it `premium`, which on a free plan raised a
  // "premium model, plan not entitled" warning about a model the user never picked
  // and the gateway serves happily.
  // The canonical own-model ref (`tenant_model:<slug>`) is the same purse as the legacy pin.
  if (isProjectEvermindRef(model) || isTenantModelRef(model)) return 'evermind';
  const byo = (surface?.byo?.models ?? []).find((m) => m.id === model);
  if (byo?.vendor) return `byo:${byo.vendor}`;
  if ((surface?.data ?? []).some((m) => m.id === model)) return 'plan';
  return 'premium';
}

/** Human label per meter key — unknown keys fall back to the raw key. */
const METER_LABEL: Record<string, string> = {
  ai_credits: 'AI credits',
  ingestion: 'Data ingested',
  error_events: 'Error events',
  outbound_fetches: 'Web fetches',
  cloud_runs: 'Cloud runs',
};

/** Render a meter amount in its own unit (bytes through the shared formatter; everything else counts). */
function fmtMeterValue(value: number, unit: string): string {
  if (value < 0) return '∞';
  if (unit !== 'bytes') return value.toLocaleString('en-US');
  return formatBytes(value);
}

/** "12,345 / 250,000 credits (5%) · 237,655 left" — or "… (unlimited)". */
export function fmtMeter(m: ChatDiagnosticsMeter): string {
  const label = METER_LABEL[m.key] ?? m.key;
  if (m.unlimited) return `${label}: ${fmtMeterValue(m.used, m.unit)} used (unlimited)`;
  return `${label}: ${fmtMeterValue(m.used, m.unit)} / ${fmtMeterValue(m.limit, m.unit)}`
    + ` (${m.percentUsed}%) · ${fmtMeterValue(m.remaining, m.unit)} left`;
}

/** The token meter is the one that actually stops a chat mid-turn (gateway 402). */
export function tokenMeter(a: ChatDiagnosticsAccount | null | undefined): ChatDiagnosticsMeter | undefined {
  return (a?.meters ?? []).find((m) => m.key === 'ai_credits');
}

/** How close a metered allowance is to stopping turns. */
export type AllowanceState = 'ok' | 'warn' | 'exhausted';

/**
 * Classify a token allowance. THE single definition of the thresholds — the
 * diagnostics signals below and any host banner must agree on when to warn, or a
 * user gets a scary banner and a calm report (or vice versa).
 *
 * Takes the structural meter shape, so hosts can pass their own
 * `/api/consumption` snapshot meter without converting it.
 *
 * `unlimited` is authoritative: a tenant the gateway does not cap must never be
 * told it is out of tokens, however large `used` grows.
 */
export function allowanceState(
  meter: { unlimited: boolean; remaining: number; percentUsed: number } | null | undefined,
): AllowanceState {
  if (!meter || meter.unlimited) return 'ok';
  if (meter.remaining <= 0) return 'exhausted';
  return meter.percentUsed >= 80 ? 'warn' : 'ok';
}

function usd(n: number): string {
  return String.fromCharCode(36) + n.toFixed(n >= 1 ? 2 : 4);
}


/** This chat's dollar rollup, or null when the host had none to pass. */
export function formatChatSpend(spend: SpendSavingsSummary | null | undefined): string | null {
  if (!spend?.spend) return null;
  const s = spend.spend;
  const saved = spend.saved;
  const savedBit = saved && (saved.measuredUsd > 0 || saved.estimatedUsd > 0)
    ? ` · saved ${usd(saved.measuredUsd)} measured / ${usd(saved.estimatedUsd)} estimated (${saved.tokensSaved.toLocaleString('en-US')} tok)`
    : '';
  const unpriced = s.unpricedTokens > 0
    ? ` · ${s.unpricedTokens.toLocaleString('en-US')} tok unpriced`
    : '';
  return (
    `- This chat's cost: platform ${usd(s.platformUsd)} · your key ${usd(s.yourKeyUsd)} · total ${usd(s.totalUsd)}`
    + ` · ${s.promptTokens.toLocaleString('en-US')} prompt + ${s.completionTokens.toLocaleString('en-US')} completion tok`
    + ` · ${s.requests} request(s)${unpriced}${savedBit}`
  );
}
