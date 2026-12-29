/**
 * The model + account provenance of a Brain run (split out of `brainTriage.ts`, which re-exports every name here): the
 * unresolved-BYO entries with their remediation hints, and the shared header lines both copy surfaces render.
 */
import {
  accountUsedInTrace,
  byoUnresolvedInTrace,
  isEvermindModel,
  modelsUsedInTrace,
} from './brainTraceReaders';
import type { BrainTraceEvent } from './brainTraceEvent';

/** One connected-but-unresolved provider + WHY (the gateway encodes `provider:reason`
 *  in `x-builderforce-byo-unresolved`, e.g. `anthropic:revoked`). `reason` is '' when the
 *  gateway sent a bare provider (older gateway). */
export interface ByoUnresolvedEntry {
  provider: string;
  reason: string;
}

/** Parse the run's `provider:reason` unresolved entries into structured form. Accepts the
 *  bare-provider form too (reason ''), so an older gateway still renders. */
export function parseByoUnresolved(entries: readonly string[]): ByoUnresolvedEntry[] {
  return entries.map((e) => {
    const i = e.indexOf(':');
    return i === -1 ? { provider: e, reason: '' } : { provider: e.slice(0, i), reason: e.slice(i + 1) };
  });
}

/** An actionable hint for a {@link ByoUnresolvedEntry} reason — the SINGLE source both the
 *  triage report and the live webview banner render, so "what do I do about it" never drifts. */
export function byoReasonHint(reason: string): string {
  switch (reason) {
    case 'revoked':
      return 'its token was revoked or expired — reconnect it in the web app under Settings ▸ API Keys';
    case 'expired':
      return 'its token expired and the refresh failed (often transient) — retry, or reconnect it under Settings ▸ API Keys';
    case 'undecryptable':
      return 'its stored credential could not be read — re-enter it under Settings ▸ API Keys';
    case 'unsupported-auth':
      return 'it is stored as a subscription (OAuth) but this provider only supports an API key — re-connect it with an API key under Settings ▸ API Keys';
    case 'other-workspace':
      return 'you connected this account in a DIFFERENT workspace — switch to that workspace, or connect it in this one under Settings ▸ API Keys';
    case 'host_not_trusted':
      return 'it is reachable only through an agent host, and no host online now was registered by a workspace manager or by you — ask a manager to register the host, or connect one of your own';
    default:
      return 'it could not be used this run — reconnect it under Settings ▸ API Keys';
  }
}

/** A one-line summary of an unresolved provider: `anthropic (revoked): <hint>`. */
export function byoUnresolvedSummary(entry: ByoUnresolvedEntry): string {
  return `${entry.provider}${entry.reason ? ` (${entry.reason})` : ''}: ${byoReasonHint(entry.reason)}`;
}

/** Human label for an `x-builderforce-account` value. */
function accountLabel(account: string): string {
  return account === 'own'
    ? "the tenant's own connected account"
    : account === 'shared_byo_unused'
      ? 'the shared model pool (a connected account existed but was NOT used)'
      : account === 'shared'
        ? 'the shared model pool'
        : account;
}

/**
 * The model + account provenance header lines, derived from the trace. The SINGLE
 * source both copy surfaces use (the web {@link buildBrainTriageReport} and the VS
 * Code `transcript.ts`) so "which surface / model / account served this, and was a
 * connected account left unused" is rendered identically — no drift, no surface
 * missing the account/BYO context (the "vsix copy missing info" gap). `surface`
 * names WHERE the run happened (e.g. `VS Code (VSIX)` / `Web`); omit when unknown.
 */
export function formatBrainProvenance(
  events: BrainTraceEvent[],
  opts: { configuredModel?: string; surface?: string } = {},
): string[] {
  const lines: string[] = [];
  if (opts.surface) lines.push(`Surface: ${opts.surface}`);
  lines.push(`Configured model: ${opts.configuredModel || '(gateway auto-select)'}`);
  const used = modelsUsedInTrace(events);
  if (used.length) lines.push(`Models used: ${used.join(', ')}`);
  const evermind = used.filter(isEvermindModel);
  if (evermind.length) lines.push(`BuilderForce model: yes — ${evermind.join(', ')}`);
  const account = accountUsedInTrace(events);
  if (account) lines.push(`Account: ${accountLabel(account)}`);
  const byoUnresolved = parseByoUnresolved(byoUnresolvedInTrace(events));
  if (byoUnresolved.length) {
    lines.push('⚠ CONNECTED ACCOUNT NOT USED — a connected account existed but the run fell back to the shared pool instead of your own model:');
    for (const e of byoUnresolved) lines.push(`  • ${byoUnresolvedSummary(e)}`);
  }
  return lines;
}
