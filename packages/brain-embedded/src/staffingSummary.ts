/**
 * staffingSummary — "work was filed; is anybody actually running it?"
 *
 * Measured on chat #113: a Work-mode run made 141 tool calls, filed 12 tickets
 * (epics + tasks) and staffed NOBODY. Its `kanban.coordinate`,
 * `kanban.materialize_work_items` and `kanban.assess_resource` calls all came back
 * `403 manager role required`, nothing compensated, and every other diagnostic signal
 * read clean — no exhaustion, no truncation, no narrated calls, tokens fine. The report
 * a user copied said the run was healthy, because by every signal we measured it was:
 * twelve successful creates and a wall of green tool steps.
 *
 * The missing fact is structural, not statistical: filing work and STARTING it are two
 * different outcomes, and a report that counts tool calls cannot tell them apart. This
 * module counts the second one — how many dispatch/coordination attempts were made, how
 * many of them actually put someone on the work, which ones were refused and why, and
 * whether any slice the Brain did itself was done in a real team agent's persona (a
 * `spawn_agent` carrying `as_agent`). From those four numbers the verdict falls out:
 * a ticket with nobody on it has not started, however many calls it took to create.
 *
 * Pure over the recorded trace, like the rest of `brainTriage`, so the web report, the
 * VS Code transcript and the persisted JSON report all state the same thing.
 */

import type { BrainTraceEvent } from './brainTriage';
import { isFailedToolResult } from './toolFailure';
import { isTicketWriteTool } from './ticketToolVocabulary';
import { isCodeChangeTool } from './localWorkspaceTools';
import { isLocalTicketCreateLabel } from './ticketToolVocabulary';
import { toolResultRecord } from './toolResultRecord';
import { shippedToBaseBranch } from './shipVerification';

/**
 * Writes and publishes this session made itself. Ticket creates do not count: filing
 * work and then not dispatching it is exactly the staffing gap. A successful edit,
 * commit or push means the session did the work a cloud run would have done.
 */
export function sessionWorkInTrace(events: readonly BrainTraceEvent[]): number {
  let n = 0;
  for (const ev of events) {
    if (ev.category !== 'tool' || ev.isError || isFailedToolResult(ev.result)) continue;
    if (isCodeChangeTool(ev.label) || ev.label === 'git_commit' || ev.label === 'git_push') n += 1;
  }
  return n;
}

export function sessionShippedInTrace(events: readonly BrainTraceEvent[]): number {
  const lastWrite = events.reduce((index, event, i) =>
    event.category === 'tool' && !event.isError && !isFailedToolResult(event.result)
      && (isCodeChangeTool(event.label) || event.label === 'git_commit') ? i : index, -1);
  return shippedToBaseBranch(events.slice(lastWrite + 1)) ? 1 : 0;
}

/**
 * Tool labels that put a HUMAN OR AGENT on work: the direct dispatch, the ticket
 * coordinator, the resource assessment that adds a required role, the participant
 * assignment, the work-item materialization that creates one assigned child per role,
 * and the run-now/submit path that starts an execution outright.
 *
 * Matched with `[._]` like the ticket predicate next door, because the same capability
 * reaches a trace under two spellings: the gateway ADVERTISES `builtin_kanban_coordinate`
 * while the catalog id is `kanban.coordinate`, and a label that matched only one of them
 * would under-count on whichever surface used the other.
 */
const DISPATCH_TOOL =
  /chats[._](dispatch_agent|execute_as_agent)|kanban[._](coordinate|materialize_work_items|assess_resource|assign_participant)|executions[._]submit|run[._-]?now/i;

/** True when this tool call was an attempt to put somebody on the work. */
export function isDispatchTool(label: string): boolean {
  return DISPATCH_TOOL.test(label);
}

/** Longest refusal message quoted per refused attempt — same ceiling the error steps use. */
const MAX_REFUSAL_CHARS = 180;

/** One `spawn_agent` delegation that ran in a named team agent's persona. */
export interface PersonaSubagent {
  /** The agent the parent asked for, exactly as it passed it (`as_agent`). */
  agent: string;
  /** The delegation's own label, so a reader can see WHAT that persona was given. */
  label: string;
  /** Whether the child came back with an answer: the spawn succeeded and its final reported state is `done` (or unknown yet). */
  ok: boolean;
  /** The final state a `wait_agents` report gave this child (`done`, `failed`, `stopped`, ...); absent while unknown. */
  state?: string;
}

/** One refused staffing attempt: which tool, and the reason it gave. */
export interface DispatchRefusal {
  label: string;
  message: string;
}

/**
 * What this run FILED versus what it STAFFED. Every field is a count of observed trace
 * steps — nothing here is inferred from prose.
 */
export interface StaffingSummary {
  /**
   * Board work items this run filed — created or linked. Counted with the SAME predicate
   * {@link isTicketWriteTool} that the unbacked-ticket-claim honesty check uses, so
   * "what counts as filing work" is one list in one place rather than two that drift.
   * (An Epic is a `tasks.create` with `taskType: "epic"`, so it is counted here too.)
   */
  ticketsCreated: number;
  /** Of those, the ones filed with the editor's device-local create: on this machine, not yet on the account's board. */
  filedLocally: number;
  /** Calls that tried to put somebody on work — see {@link isDispatchTool}. */
  dispatchAttempts: number;
  /** Of those, the ones that actually did: no error, and any `autoRun.dispatched` true. */
  dispatched: number;
  /** The refused ones, with the reason each gave (this is where `403 manager role required` lands). */
  dispatchRefusals: DispatchRefusal[];
  /** Delegations carrying `as_agent` — work the Brain did HERE, in a team agent's persona. */
  personaSubagents: PersonaSubagent[];
  /**
   * The one-word answer:
   *  - `no-work-filed`     — nothing was filed and nothing was staffed; there is no gap.
   *  - `staffed`           — somebody (or some persona) is on the work.
   *  - `filed-not-staffed` — work exists, and nobody was even ASKED to run it.
   *  - `filed-locally`     — every ticket was filed on this device; the session and its local sub-agents run the
   *                           work here, and the tickets sync to the account when sync is on (the import never staffs).
   *  - `staffing-refused`  — somebody was asked and the platform said no.
   *  - `self-served`       — work was filed, nobody was dispatched, and none was needed: the
   *                           session performed local work ({@link sessionWorkInTrace}).
   *                           A neutral outcome, not the staffing gap `filed-not-staffed` names.
   */
  verdict: 'no-work-filed' | 'staffed' | 'filed-not-staffed' | 'filed-locally' | 'staffing-refused' | 'self-served';
}


/**
 * Did this staffing call actually staff anything?
 *
 * Two separate questions, and the second is the one that used to be missed: the call can
 * SUCCEED and still have put nobody on the work. `tasks.create` / `tasks.update` /
 * `kanban.coordinate` answer that on `autoRun.dispatched` (or a bare `dispatched`), and a
 * `dispatched:false` there is the platform saying "nothing started" in the same breath as
 * a 200. Where the result carries neither field, a non-error IS the dispatch.
 */
function didDispatch(ev: BrainTraceEvent): boolean {
  if (ev.isError || isFailedToolResult(ev.result)) return false;
  const r = toolResultRecord(ev.result);
  if (!r) return true;
  const autoRun = r.autoRun && typeof r.autoRun === 'object' ? (r.autoRun as Record<string, unknown>) : null;
  if (autoRun && typeof autoRun.dispatched === 'boolean') return autoRun.dispatched;
  if (typeof r.dispatched === 'boolean') return r.dispatched;
  return true;
}

/** The message a refused staffing call gave, flattened and trimmed. */
function refusalMessage(ev: BrainTraceEvent): string {
  const r = toolResultRecord(ev.result);
  const raw =
    (r && typeof r.error === 'string' && r.error)
    || (r && typeof r.detail === 'string' && r.detail)
    || (r && r.autoRun && typeof r.autoRun === 'object' && typeof (r.autoRun as Record<string, unknown>).detail === 'string'
      ? String((r.autoRun as Record<string, unknown>).detail)
      : '')
    || (typeof ev.result === 'string' ? ev.result : '')
    || (r ? JSON.stringify(r) : '')
    || 'no reason given';
  const flat = String(raw).replace(/\s+/g, ' ').trim();
  return flat.length > MAX_REFUSAL_CHARS ? `${flat.slice(0, MAX_REFUSAL_CHARS)}…` : flat || 'no reason given';
}

/** `as_agent`, as the model passed it. Empty when the delegation named no persona. */
function asAgentOf(args: unknown): string {
  const a = args && typeof args === 'object' ? (args as Record<string, unknown>) : null;
  const v = a?.as_agent;
  return typeof v === 'string' ? v.trim() : '';
}

const WAIT_AGENTS_TOOL = /(^|[._])wait_agents$/;

/** Fold one `wait_agents` result's `reports[]` into handle → state; a later report overwrites an earlier one. */
function recordWaitReports(ev: BrainTraceEvent, finalStates: Map<string, string>): void {
  const reports = toolResultRecord(ev.result)?.reports;
  if (!Array.isArray(reports)) return;
  for (const raw of reports) {
    const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    if (r && typeof r.handle === 'string' && typeof r.state === 'string') finalStates.set(r.handle, r.state);
  }
}

/** Derive the staffing picture from a recorded trace. Pure — no clock, no I/O. */
export function staffingSummaryInTrace(events: BrainTraceEvent[]): StaffingSummary {
  let ticketsCreated = 0;
  let filedLocally = 0;
  let dispatchAttempts = 0;
  let dispatched = 0;
  const dispatchRefusals: DispatchRefusal[] = [];
  const personaSubagents: PersonaSubagent[] = [];
  const handles: string[] = [];
  const finalStates = new Map<string, string>();

  for (const ev of events) {
    if (ev.category !== 'tool') continue;
    if (isTicketWriteTool(ev.label) && !ev.isError && !isFailedToolResult(ev.result)) {
      ticketsCreated += 1;
      if (isLocalTicketCreateLabel(ev.label)) filedLocally += 1;
    }
    if (isDispatchTool(ev.label)) {
      dispatchAttempts += 1;
      if (didDispatch(ev)) dispatched += 1;
      else dispatchRefusals.push({ label: ev.label, message: refusalMessage(ev) });
    }
    if (ev.label === 'spawn_agent') {
      const agent = asAgentOf(ev.args);
      if (!agent) continue;
      const args = ev.args as { label?: unknown; task?: unknown } | undefined;
      const result = toolResultRecord(ev.result);
      const label =
        (typeof args?.label === 'string' && args.label.trim())
        || (typeof result?.label === 'string' && result.label.trim())
        || (typeof args?.task === 'string' ? args.task.trim().slice(0, 60) : '')
        || 'delegated work';
      const handle = typeof result?.handle === 'string' ? result.handle : '';
      handles.push(handle);
      personaSubagents.push({
        agent,
        label,
        ok: !ev.isError && !isFailedToolResult(ev.result) && result?.ok !== false,
      });
    } else if (WAIT_AGENTS_TOOL.test(ev.label)) {
      recordWaitReports(ev, finalStates);
    }
  }

  // A spawn returns `{ok:true, running:true}` at start, so its own `ok` says nothing about how the
  // child ENDED. The latest wait report for the handle does; no report yet means still running.
  personaSubagents.forEach((p, i) => {
    const state = handles[i] ? finalStates.get(handles[i]) : undefined;
    if (!state) return;
    p.state = state;
    if (state !== 'done') p.ok = false;
  });

  // Somebody on the work beats everything: a run that dispatched and was ALSO refused
  // once is staffed, not refused. Then a refusal, because it names an actionable cause.
  // Then work with nobody asked. Only a run that filed nothing and asked nobody is clear.
  const verdict: StaffingSummary['verdict'] =
    dispatched > 0 || personaSubagents.some((p) => p.ok)
      ? 'staffed'
      : dispatchRefusals.length > 0
        ? 'staffing-refused'
        : ticketsCreated > 0 && filedLocally === ticketsCreated
          ? 'filed-locally'
          : ticketsCreated > 0
          ? (sessionWorkInTrace(events) > 0 ? 'self-served' : 'filed-not-staffed')
          : 'no-work-filed';

  return { ticketsCreated, filedLocally, dispatchAttempts, dispatched, dispatchRefusals, personaSubagents, verdict };
}

/**
 * The refusals, grouped by reason with counts — "manager role required ×5" rather than
 * the same sentence printed five times. Five identical refusals are ONE fact about the
 * run, and spelling them out individually buries it.
 */
export function formatDispatchRefusals(refusals: readonly DispatchRefusal[]): string {
  const counts = new Map<string, number>();
  for (const r of refusals) counts.set(r.message, (counts.get(r.message) ?? 0) + 1);
  return [...counts.entries()].map(([msg, n]) => (n > 1 ? `${msg} ×${n}` : msg)).join('; ');
}

/**
 * The "Likely cause" sentence for a run that filed work and staffed nobody. Lives here,
 * beside the numbers it quotes, so `brainTriage` reaches it in one call rather than
 * growing a second copy of this reasoning.
 */
export function workFiledNotStaffedVerdict(s: StaffingSummary): string {
  const refused = s.dispatchRefusals.length
    ? ` (${s.dispatchRefusals.length} refused: ${formatDispatchRefusals(s.dispatchRefusals)})`
    : '';
  return (
    `Likely WORK FILED BUT NOT STAFFED — ${s.ticketsCreated} ticket(s) created, ${s.dispatched} dispatched${refused}.`
    + ' Nobody is running the work.'
  );
}

/**
 * Render the staffing picture as report lines (empty when the run neither filed nor
 * staffed anything — a plain question does not need a staffing paragraph).
 */
export function formatStaffingSummary(s: StaffingSummary, opts?: { sessionWork?: number }): string[] {
  if (s.verdict === 'no-work-filed' && s.dispatchAttempts === 0 && s.personaSubagents.length === 0) return [];
  const refused = s.dispatchRefusals.length
    ? ` (${s.dispatchRefusals.length} refused: ${formatDispatchRefusals(s.dispatchRefusals)})`
    : '';
  // A session that wrote and shipped the change is not an unstaffed ticket. Counting
  // "0 dispatched" as "nobody is running it" is how a local editor run that committed
  // the work was reported as stuck (chat #150).
  const work = opts?.sessionWork ?? 0;
  const sessionDidIt = work > 0 && (s.verdict === 'filed-not-staffed' || s.verdict === 'staffing-refused' || s.verdict === 'self-served');
  const tail = sessionDidIt
    ? ` — the session performed local work (${work} successful edit, commit, or push calls)`
    : s.verdict === 'self-served'
      ? ' — self-served: the session itself changed the code; a cloud dispatch was not required'
    : s.verdict === 'filed-not-staffed'
      ? ' — the work was filed but nobody is running it'
      : s.verdict === 'filed-locally'
        ? ' — filed on this device; the work runs here, by the session and its local sub-agents, and the tickets sync to the account when sync is on'
      : s.verdict === 'staffing-refused'
        ? ' — every attempt to staff the work was refused, so nobody is running it'
        : '';
  const lines = [
    `Staffing: ${s.ticketsCreated} ticket(s) filed · ${s.dispatched} dispatched${refused}`
    + ` · ${s.personaSubagents.length} persona sub-agent(s)${tail}`,
  ];
  // WHO did what, when the Brain did slices itself. Without this a run that quietly did
  // the work in Ada's and Kevin's personas reads identically to one that did it anonymously.
  if (s.personaSubagents.length) {
    lines.push(
      `Persona sub-agents: ${s.personaSubagents.map((p) => `${p.agent} — ${p.label}${p.ok ? '' : ` (${p.state && p.state !== 'done' ? p.state : 'no answer'})`}`).join('; ')}`,
    );
  }
  return lines;
}
