/**
 * Brain execution triage — capture the Brain's run (LLM steps, tool chain,
 * intermediate assistant messages, and errors) as a single paste-able report.
 *
 * This mirrors the "Copy triage info" report the Observability/Logs view emits
 * for host & cloud agents, but for the in-browser Brain agent loop. The loop
 * (useBrainConversation) records a BrainTraceEvent per step; this module turns
 * the recorded trace + the visible conversation into one report a user can drop
 * straight into a bug report.
 *
 * This module owns the report assembly and stays the ONE import for everything below; the parts live beside it:
 *   - `brainTraceEvent`         the recorded step type
 *   - `brainClaimDetectors`     unbacked write/ticket claims, narrated-but-unmade tool calls
 *   - `brainTraceReaders`       stall / failover / models / account / memory readers over the trace
 *   - `brainProvenance`         model + account + unresolved-BYO header lines
 *   - `brainDiagnosticsTypes`   the `BrainDiagnostics` shape
 *   - `brainDiagnosticsCompute` `computeBrainDiagnostics`
 */

import type { BrainMessage } from './types';
import { traceWithPersistedSteps } from './persistedSteps';
import { sessionShippedInTrace } from './staffingSummary';
import { parseMessageProvenance } from './provenance';
import { isTicketWriteTool } from './ticketToolVocabulary';
import { midRunNotice, type BrainRunActivity } from './runActivity';
import { formatBrainDiagnostics } from './brainDiagnosticsText';
import { isFailedToolResult } from './toolFailure';
import type { BrainTraceEvent } from './brainTraceEvent';
import {
  UNBACKED_TICKET_CLAIM_NOTICE,
  UNBACKED_WRITE_CLAIM_NOTICE,
  detectUnbackedTicketClaim,
  detectUnbackedWriteClaim,
} from './brainClaimDetectors';
import { formatBrainProvenance } from './brainProvenance';
import { computeBrainDiagnostics } from './brainDiagnosticsCompute';
import { composerCommandExchanges, type ComposerCommandOutcome } from './composerCommandRows';

export { isTicketWriteTool };

// Lives in the leaf `toolFailure.ts` (no import cycles); re-exported for existing callers.
export { isFailedToolResult };

// The report TEXT lives in `brainDiagnosticsText.ts`; re-exported so this stays the one import.
export { formatBrainDiagnostics };
// Moved to `staffingSummary.ts` beside the staffing verdict that reads it; re-exported for callers.
export { sessionShippedInTrace };

export type { BrainTraceEvent } from './brainTraceEvent';
export {
  UNBACKED_TICKET_CLAIM_NOTICE,
  UNBACKED_WRITE_CLAIM_NOTICE,
  detectAnnouncedButUnmadeToolCall,
  detectUnbackedTicketClaim,
  detectUnbackedWriteClaim,
} from './brainClaimDetectors';
export {
  accountUsedInTrace,
  answeredInProseInTrace,
  byoUnresolvedInTrace,
  formatMemoryUsage,
  isEvermindModel,
  memoryAnswersInTrace,
  memoryUsageInTrace,
  modelFailoversInTrace,
  modelsUsedInTrace,
  narratedUnadvertisedInTrace,
  stallRecoveredInTrace,
  stallRecoveriesInTrace,
  stallUnrecoveredInTrace,
  streamRetriesInTrace,
  unresolvedAppFailuresInTrace,
} from './brainTraceReaders';
export type { MemoryAnsweredTurn, MemoryUsageSummary } from './brainTraceReaders';
export {
  byoReasonHint,
  byoUnresolvedSummary,
  formatBrainProvenance,
  parseByoUnresolved,
} from './brainProvenance';
export type { ByoUnresolvedEntry } from './brainProvenance';
export { computeBrainDiagnostics } from './brainDiagnosticsCompute';
export { ROLE_GATE_REMEDIATION, parseRoleGateRefusal } from './roleGateRefusal';
export type { BrainDiagnostics, BrainDiagnosticsContext } from './brainDiagnosticsTypes';

/**
 * Tool-catalog exposure (`ToolExposure` / `toolExposureInTrace`) is extracted to its
 * own module (`toolExposure.ts`, PRD 45 §4.7 B8 — chat #216: the "Tools advertised"
 * counter must read the trace, not the registry ceiling). Re-exported here so
 * existing import sites keep working.
 */
export { toolExposureInTrace, type ToolExposure } from './toolExposure';

function cap(s: unknown, n = 2000): string {
  const str = typeof s === 'string' ? s : JSON.stringify(s ?? '');
  return str.length > n ? str.slice(0, n) + `… (+${str.length - n} chars)` : str;
}

const COMMAND_OUTCOME_TEXT: Record<ComposerCommandOutcome, string> = {
  ok: 'ok',
  error: 'error',
  unavailable: 'unavailable (refused, never ran)',
  'no-reply': 'no reply recorded (still running, or interrupted)',
};
const COMMAND_REPLY_LINES = 20;

/**
 * The `/` commands the person ran and what the host answered. They never reach the model, so the trace above holds no
 * record of them: without this section "I ran /starter-kit and nothing happened" has nothing to read.
 */
function composerCommandLines(messages: BrainMessage[]): string[] {
  const exchanges = composerCommandExchanges(messages);
  if (!exchanges.length) return [];
  const lines = ['', `--- Composer commands (${exchanges.length}) ---`];
  for (const exchange of exchanges) {
    lines.push(`[${exchange.at ?? ''}] ${exchange.line == null ? '(command row not loaded)' : cap(exchange.line, 300)} → ${COMMAND_OUTCOME_TEXT[exchange.outcome]}`);
    for (const line of exchange.reply.slice(0, COMMAND_REPLY_LINES)) lines.push(`    ${cap(line, 300)}`);
    if (exchange.reply.length > COMMAND_REPLY_LINES) lines.push(`    … +${exchange.reply.length - COMMAND_REPLY_LINES} more lines`);
  }
  return lines;
}

export interface BuildBrainTriageOptions {
  /** ISO capture time (caller supplies it so the module stays clock-free). */
  capturedAt: string;
  /** The trace recorded by the agent loop for the active chat. */
  events: BrainTraceEvent[];
  /** The visible conversation, included as a transcript section. */
  messages?: BrainMessage[];
  /** The chat being captured. */
  chatId?: number | null;
  chatTitle?: string;
  /** The persona / agent the Brain ran as. */
  agentLabel?: string;
  /** The model this surface was CONFIGURED with (empty ⇒ gateway auto-selects).
   *  Distinct from what actually answered, which is derived from the trace. */
  configuredModel?: string;
  /** Where the run happened (e.g. `VS Code (VSIX)` / `Web`), for provenance. */
  surface?: string;
  /** The current top-level error surfaced to the user, if any. */
  error?: string;
  /**
   * True when the run was STILL EXECUTING at capture time. The trace cannot know it,
   * and it changes how every "and then nothing happened" signal reads: a report taken
   * mid-flight describes an UNFINISHED run, not a failed one.
   */
  running?: boolean;
  /** The selected workspace is parked and the conversation ended on an error (`isWorkspaceParkedRun`). */
  workspaceParked?: boolean;
  /** The in-flight step at capture time (which tool, on what, since when). */
  activity?: BrainRunActivity | null;
}

/**
 * Assemble the Brain triage report. Same shape as the host/cloud report:
 * header → errors-first → full event log → derived log lines → transcript.
 */
export function buildBrainTriageReport(opts: BuildBrainTriageOptions): string {
  const { capturedAt, messages = [], chatId, chatTitle, agentLabel, configuredModel, surface, error, running, workspaceParked, activity } = opts;
  // The caller's `events` are the LIVE trace, which only covers the current
  // session — a reopened or resumed chat holds none of the earlier run's steps in
  // memory, only their durable `role:'tool'` rows. Merging them back in is what
  // stops the report claiming `Tool calls: 0` for a run that made twenty.
  const events = traceWithPersistedSteps(messages, opts.events);
  const errors = events.filter((e) => e.isError || e.category === 'error');
  const lines: string[] = [];

  lines.push('=== BuilderForce Brain Triage ===');
  lines.push(`Captured:  ${capturedAt}`);
  if (chatId != null) lines.push(`Chat:      #${chatId}${chatTitle ? ` — ${chatTitle}` : ''}`);
  lines.push(`Brain:     ${agentLabel || 'Brain (default)'}`);
  // Model + account provenance (surface, configured vs actual model, which account
  // served it, any connected account left unused) — the SHARED formatter, so this
  // report and the VS Code transcript agree line-for-line.
  lines.push(...formatBrainProvenance(events, { configuredModel, surface }));
  lines.push(`Steps: ${events.length} · Errors: ${errors.length} · Messages: ${messages.length}`);
  if (error) lines.push(`Last error: ${error}`);
  // CAPTURE STATE, stated once and up front. Without it every downward-looking signal
  // below ("no file was written") reads as a verdict on a run that had simply not got
  // there yet.
  if (running) lines.push(midRunNotice(activity, Date.parse(capturedAt)));

  // Diagnostics block — the A-vs-B verdict + the token/tool-payload/downgrade
  // numbers behind it. Same builder the VS Code transcript uses.
  lines.push('', ...formatBrainDiagnostics(computeBrainDiagnostics(events, configuredModel, messages, { running, workspaceParked })));

  // Structural honesty flag — a "saved the file" claim with no successful file-write
  // tool call this run (the "it said it updated the file but didn't" failure mode).
  if (detectUnbackedWriteClaim(events, messages)) lines.push('', UNBACKED_WRITE_CLAIM_NOTICE);
  if (detectUnbackedTicketClaim(events, messages)) lines.push('', UNBACKED_TICKET_CLAIM_NOTICE);

  if (errors.length) {
    lines.push('', `--- Errors (${errors.length}) ---`);
    for (const ev of errors) {
      lines.push(`[${ev.ts}] ${ev.label} (${ev.category}) — ${cap(ev.result ?? ev.args ?? '')}`);
    }
  }

  lines.push('', `--- Execution trace (${events.length}) ---`);
  for (const ev of events) {
    lines.push(
      `[${ev.ts}] ${ev.label} (${ev.category})${ev.durationMs != null ? ` · ${ev.durationMs}ms` : ''}${ev.isError ? ' · ERROR' : ''}`,
    );
    if (ev.args !== undefined) lines.push(`    args:   ${cap(ev.args)}`);
    if (ev.result !== undefined) lines.push(`    result: ${cap(ev.result)}`);
  }

  // Derived log lines — a flat, level-prefixed view of the same trace, matching
  // the host/cloud "Logs" section so a reader can scan it the same way.
  lines.push('', `--- Logs (${events.length}) ---`);
  for (const ev of events) {
    const level = ev.isError || ev.category === 'error' ? 'ERROR' : 'INFO';
    const summary = ev.result !== undefined ? cap(ev.result, 300) : cap(ev.args, 300);
    lines.push(`[${ev.ts}] ${level.padEnd(5)} ${ev.label}${summary ? ` — ${summary}` : ''}`);
  }

  lines.push(...composerCommandLines(messages));

  if (messages.length) {
    lines.push('', `--- Conversation (${messages.length}) ---`);
    for (const m of messages) {
      const who = m.role.toUpperCase();
      const model = m.role === 'assistant' ? parseMessageProvenance(m)?.model : undefined;
      const stamp = model ? ` · ${model}` : '';
      lines.push(`[${m.createdAt ?? ''}] ${who}${stamp}: ${cap(m.content, 1500)}`);
    }
  }

  return lines.join('\n');
}
