/**
 * The EXECUTION HISTORY half of the "Copy diagnostics" report (split out of `chatDiagnostics.ts`): dispatcher / executor glosses,
 * the shell-capability test and the run-history section lines.
 */
import type { ChatDiagnosticsRuns } from './chatDiagnosticsTypes';

/** How many runs the report prints in full before it summarises the rest. */
const MAX_RUNS_LISTED = 10;

/**
 * Plain-English gloss for a `submitted_by` label — WHICH pathway started a run.
 *
 * The raw label is kept beside the gloss, never replaced by it: `system:lane-auto` and
 * `user:22c5fd96…` are the facts, and a reader who knows the vocabulary should not have
 * to trust a translation. The gloss is there for the reader who does not.
 */
function dispatcherGloss(submittedBy: string): string {
  if (submittedBy.startsWith('user:')) return 'a human pressed Run';
  if (submittedBy.startsWith('system:lane-auto')) return 'board autonomy, not this conversation';
  if (submittedBy.startsWith('system:coordinator')) return "the manager's coordination pass";
  if (submittedBy.startsWith('manager:')) return 'the manager';
  if (submittedBy.includes('lane-approver')) return 'a lane approver';
  // composeDispatcherLabel('system:auto-exec', 'producer'|'reviewer', roleKey),
  // or the bare sweep label in autonomousExecutionSweep.
  if (submittedBy.startsWith('system:auto-exec')) return autoExecGloss(submittedBy);
  return 'unrecognised dispatcher';
}

/** `system:auto-exec[:producer|reviewer[:role]]` — board autonomy, with the role when it was composed. */
function autoExecGloss(submittedBy: string): string {
  const rest = submittedBy.slice('system:auto-exec'.length).replace(/^:/, '');
  const [kind, ...roleParts] = rest.split(':').filter(Boolean);
  const role = roleParts.join(':');
  if (kind === 'producer') return role ? `board autonomy, producing as ${role}` : 'board autonomy (auto-exec producer)';
  if (kind === 'reviewer') return role ? `board autonomy, reviewing as ${role}` : 'board autonomy (auto-exec reviewer)';
  return 'board autonomy (auto-exec)';
}

/**
 * WHERE a run executed, in the terms that decide what it could do. The distinction the
 * gloss exists for is capability, not hosting: 'durable' is not a smaller container, it
 * is a surface with no shell at all.
 */
function executorGloss(executor: string | null | undefined, sandbox?: string | null): string {
  if (executor === 'on-prem') return "on-prem machine (real shell, the machine's own clone)";
  if (sandbox === 'container') return 'cloud, container sandbox (real shell + clone — can build, type-check and test)';
  if (sandbox === 'actions' || executor === 'github_actions') return "cloud, GitHub Actions sandbox (the repo's own runner)";
  if (sandbox === 'none') return 'cloud, NO sandbox (edits over the git API; cannot build or test)';
  // A run from before the sandbox stamp: a `container` ran its own loop with a shell, a
  // `durable` one had none.
  if (executor === 'container') return 'container (real shell + local clone — can build, type-check and test)';
  if (executor === 'durable') return 'durable (serverless, NO shell — edits over the git API; cannot build or test)';
  return 'executor not recorded';
}

/** Could this run compile what it wrote? `false` only when we KNOW it could not. */
export function runHasShell(run: { executor?: string | null; sandbox?: string | null }): boolean | null {
  if (run.sandbox) return run.sandbox !== 'none';
  if (run.executor === 'durable') return false;
  if (run.executor === 'container' || run.executor === 'on-prem' || run.executor === 'github_actions') return true;
  return null;
}

/** `2026-09-21T03:45:34.121Z` → `2026-09-21 03:45` — a timestamp a person can scan. */
function shortTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso;
}

/**
 * The EXECUTION HISTORY section: what actually ran for this chat, and who started it.
 *
 * Three outcomes, and they are deliberately worded so they cannot be confused:
 *  - NOT GATHERED   — the surface did not read it. Says so; claims nothing.
 *  - nothing to run — the chat links no runnable ticket, so an empty history is
 *                     arithmetic rather than evidence.
 *  - zero runs      — the chat HAS runnable tickets and none was ever dispatched. This
 *                     is the finding, and it is the one a report could not state before:
 *                     the transcript of a chat whose work was done by the local session
 *                     is indistinguishable from one whose agents are working on it.
 */
export function runHistoryLines(runs: ChatDiagnosticsRuns | null | undefined, sessionWork: number): string[] {
  if (!runs) {
    return ['- Execution history: not gathered (this surface did not read the chat\'s runs — absent is NOT the same as "nothing ran")'];
  }
  if (runs.linkedRunnableTickets === 0 && runs.runs.length === 0) {
    return ['- Execution history: this snapshot shows zero linked runnable tickets and zero runs. Recent local work and ticket links may appear separately in the trace.'];
  }
  if (runs.runs.length === 0 && sessionWork > 0) {
    return [
      `- Execution history: self-served. The snapshot shows zero runs for ${runs.linkedRunnableTickets} linked runnable ticket(s). The trace records ${sessionWork} successful local work calls.`,
    ];
  }
  if (runs.runs.length === 0) {
    return [
      `- Execution history: ZERO runs against ${runs.linkedRunnableTickets} linked runnable ticket(s).`
        + ' No cloud agent has ever been dispatched for this chat — any code that changed was changed by the session itself.',
    ];
  }
  const out: string[] = [];
  out.push(
    `- Execution history (${runs.runs.length} run(s) over ${runs.linkedRunnableTickets} linked runnable ticket(s), newest first)`
      + ` · started by: ${runs.dispatchers.map((dsp) => `${dsp} (${dispatcherGloss(dsp)})`).join(', ')}`,
  );
  const executors = runs.executors ?? [];
  if (executors.length > 0) {
    out.push(`  - ran on: ${executors.map((e) => executorGloss(e)).join('; ')}`);
  }
  for (const run of runs.runs.slice(0, MAX_RUNS_LISTED)) {
    const who = run.agentName?.trim() || run.agentRef || 'no agent recorded';
    const ticket = `#${run.taskId}${run.taskTitle ? ` "${run.taskTitle}"` : ''}`;
    // `produced` is the run's own verdict on whether it left anything behind. A COMPLETED
    // run that produced nothing is the failure mode the autonomy breaker exists for, and
    // it reads as success everywhere that only prints the status.
    const produced = run.produced === true ? ' · produced output'
      : run.produced === false ? ' · produced NOTHING'
      : '';
    const failed = run.errorMessage ? ` · ${run.errorMessage}` : '';
    const where = run.hostName
      ? ` · on on-prem "${run.hostName}"`
      : run.executor ? ` · on ${run.executor}${run.sandbox ? ` (sandbox: ${run.sandbox})` : ''}` : ' · on ? (executor not recorded)';
    out.push(
      `  - run #${run.executionId} · ${who} · ${ticket} · ${run.status}${produced}${where}`
        + ` · by ${run.submittedBy}${run.source ? ` via ${run.source}` : ''}`
        + ` · ${shortTime(run.createdAt)}${run.completedAt ? ` → ${shortTime(run.completedAt)}` : ''}${failed}`,
    );
  }
  if (runs.runs.length > MAX_RUNS_LISTED) {
    out.push(`  - …and ${runs.runs.length - MAX_RUNS_LISTED} earlier run(s) not listed.`);
  }
  return out;
}
