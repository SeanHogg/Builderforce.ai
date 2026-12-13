import { B as BrainTraceEvent, H as HandOffDecision, a as BrainMessage } from './handOffParallelism-8KHS2MMg.cjs';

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

/** True when this tool call was an attempt to put somebody on the work. */
declare function isDispatchTool(label: string): boolean;
/** One `spawn_agent` delegation that ran in a named team agent's persona. */
interface PersonaSubagent {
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
interface DispatchRefusal {
    label: string;
    message: string;
}
/**
 * What this run FILED versus what it STAFFED. Every field is a count of observed trace
 * steps — nothing here is inferred from prose.
 */
interface StaffingSummary {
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
/** Derive the staffing picture from a recorded trace. Pure — no clock, no I/O. */
declare function staffingSummaryInTrace(events: BrainTraceEvent[]): StaffingSummary;
/**
 * The refusals, grouped by reason with counts — "manager role required ×5" rather than
 * the same sentence printed five times. Five identical refusals are ONE fact about the
 * run, and spelling them out individually buries it.
 */
declare function formatDispatchRefusals(refusals: readonly DispatchRefusal[]): string;
/**
 * The "Likely cause" sentence for a run that filed work and staffed nobody. Lives here,
 * beside the numbers it quotes, so `brainTriage` reaches it in one call rather than
 * growing a second copy of this reasoning.
 */
declare function workFiledNotStaffedVerdict(s: StaffingSummary): string;
/**
 * Render the staffing picture as report lines (empty when the run neither filed nor
 * staffed anything — a plain question does not need a staffing paragraph).
 */
declare function formatStaffingSummary(s: StaffingSummary, opts?: {
    sessionWork?: number;
}): string[];

/**
 * Which model served each ROLE, and how the run moved from analysis to code.
 *
 * The per-model scorecard says what each model did; it cannot say that every `code`
 * turn was answered by the model that planned, or that analysis never ended. Chat #6
 * read as "MiniMax: 899 turns" while the real story was 778 `plan` turns, 262 `code`
 * turns on the same Flash model, 198 analysis→code re-asks that changed nothing and
 * zero `hand_off` calls. These lines tell that story from the recorded trace.
 *
 * Pure over the trace, like `modelScorecard.ts`, so every copy surface renders the same.
 */

interface RoleRouting {
    role: string;
    turns: number;
    /** Turns per model that served this role, most first. */
    models: Array<{
        model: string;
        turns: number;
    }>;
    /** Gateway failovers seen on this role's turns, most first (`model:status kind`). */
    failovers: Array<{
        failover: string;
        turns: number;
    }>;
}
interface RoutingByRole {
    roles: RoleRouting[];
    /** Analysis → code re-asks (`llm.role_handoff`). */
    coderReasks: number;
    /** Explicit `hand_off` calls the planner made. */
    handOffs: number;
    /** Times a rule forced the hand-off turn: the analysis budget (`loop.hand_off_due`) or A3's escalation
     *  (`loop.progress_forced` with `forced: 'hand_off'`, e.g. the read-only streak). */
    handOffsForced: number;
    /** Of {@link handOffsForced}, the ones A3's progress guard forced. */
    handOffsForcedByProgress?: number;
    /** The progress signals behind those (e.g. `read_only_streak`), distinct, in trace order. */
    handOffsForcedSignals?: string[];
    /** Times analysis ended without a hand-off once the budget was spent. */
    planBudgetsSpent: number;
    /** How each hand-off ran (`hand_off.mode`): side by side, inline or mixed, and the overlap that decided it. */
    handOffModes?: HandOffDecision[];
    /** Plans sent back once because their tasks' paths overlapped (`hand_off.scope_clash`). */
    handOffClashesRefused?: number;
}

/**
 * Run findings (PRD 46 §3.1/§3.3): what a recorded agent run did wrong, named deterministically from its trace.
 *
 * The report types are structurally identical to the knowledge-graph-view port contract (`AgentRunReport` in
 * `packages/knowledge-graph-view/src/types.ts`): the view never imports brain-embedded, and the VS Code adapter is
 * where the two meet and the compiler proves they match. Keep the field names in step with that contract.
 */

type RunFindingSeverity = 'info' | 'warn' | 'error';
interface RunFindingsSummary {
    id: string;
    title: string;
    startedAt: string;
    endedAt: string;
    models: readonly string[];
    turns: number;
    counts: Readonly<Record<RunFindingSeverity, number>>;
}
type RunTurnKind = 'read' | 'write' | 'forced' | 'text' | 'failed';
interface RunFindingsTurn {
    index: number;
    role: string;
    model: string;
    kind: RunTurnKind;
    toolCalls: number;
    promptTokens: number;
    completionTokens: number;
    durationMs: number;
}
/** A note a host renders in its own words on an evidence row (`agentRuns.evidenceNotes[note]`, holes = `params`). */
type RunFindingEvidenceNote = 'argBytes' | 'argBytesShared' | 'slowTurn';
interface RunFindingEvidence {
    step: number;
    turn?: number;
    label: string;
    path?: string;
    /** Text the run itself carried (a message, a title, an edit's new text) — never words of ours. */
    excerpt?: string;
    /** What this row measured, rendered by the host from its labels with {@link RunFindingEvidence.params}. */
    note?: RunFindingEvidenceNote;
    /** The note's numbers. */
    params?: Readonly<Record<string, number>>;
}
interface RunFinding {
    id: string;
    kind: RunFindingKind;
    severity: RunFindingSeverity;
    params: Readonly<Record<string, string | number>>;
    evidence: readonly RunFindingEvidence[];
}
interface RunFindingsFile {
    path: string;
    writes: number;
    checked: boolean;
}
interface RunFindingsReport {
    summary: RunFindingsSummary;
    turns: readonly RunFindingsTurn[];
    findings: readonly RunFinding[];
    files: readonly RunFindingsFile[];
}
/** Every kind a detector can name (PRD 46 §3.1). */
type RunFindingKind = 'analysis_overrun' | 'unkept_readiness' | 'serial_single_writes' | 'prompt_bloat' | 'unverified_writes' | 'bracket_break' | 'edit_churn' | 'filed_then_inline' | 'same_model_roles' | 'oversized_args' | 'slow_turns' | 'repeated_narration' | 'stopped_unverified' | 'review_cap_hit';
/** One tool step of the run, read once. `step` is its 1-based position in the merged trace. */
interface ViewCall {
    step: number;
    /** The turn whose tool steps it followed; 0 for a step before the first turn. */
    turn: number;
    name: string;
    args: Record<string, unknown>;
    ok: boolean;
    /** Bytes of its arguments as recorded (JSON, UTF-8). */
    argBytes: number;
    /** A code change that ran and succeeded (not refused, failed or answered from the read cache). */
    write: boolean;
    /** A successful typecheck / test / diagnostics / lint call. */
    check: boolean;
    /** The error text of a failed call's result, when it carried one (`ok === false`, string `error`). */
    error?: string;
    /** The workspace paths a write changed. */
    paths: readonly string[];
}
/** One model turn: an `llm.complete` and the tool steps that followed it. */
interface ViewTurn {
    index: number;
    step: number;
    role: string;
    model: string;
    kind: RunTurnKind;
    /** Structured calls the model emitted (the turn's own count). */
    toolCalls: number;
    promptTokens: number;
    completionTokens: number;
    durationMs: number;
    /** Bytes of tool-call arguments the turn emitted. */
    argBytes: number;
    /** The analysis budget forced this turn's hand-off (`loop.hand_off_due` before it). */
    forced: boolean;
    /** The turn's visible text (`agent.message`), empty when it wrote none. */
    text: string;
    /** The tool steps that followed it. */
    calls: readonly ViewCall[];
    /** The `via` of an explicit hand-off recorded on this turn (`llm.role_handoff`). */
    handOffVia?: string;
}
/** The run, read once from its merged trace; every detector reads this and nothing else. */
interface RunView {
    events: readonly BrainTraceEvent[];
    messages: readonly BrainMessage[];
    turns: readonly ViewTurn[];
    calls: readonly ViewCall[];
    /** The user's Stop, when it is the run's last act (no turn completed after it). */
    stopped: {
        step: number;
        model?: string;
    } | null;
    routing: RoutingByRole;
    staffing: StaffingSummary;
}
type RunFindingDetector = (view: RunView) => RunFinding[];

/**
 * persistedSteps — the READER for the durable tool/memory step rows the agent
 * loop writes, and the counterpart to `brainRunStore.persistStep`.
 *
 * A run's `trace` is IN-MEMORY ONLY: it lives on the run cell and is gone the
 * moment the chat is closed, remounted, or resumed in another window. That is
 * exactly why every tool/memory step is ALSO persisted as a `role:'tool'` message
 * whose `metadata` carries `{ kind:'step', … }`.
 *
 * Every consumer that wants "the steps of this conversation" therefore has to read
 * BOTH sources and de-duplicate. The timeline already did; the triage diagnostics
 * did not — it counted the live `trace` alone, so a copied transcript of a reopened
 * chat rendered 20 tool calls from the persisted rows while the Diagnostics block
 * above it said `Tool calls: 0`, `Tool results: 0 B`, and — starved of signal —
 * `Likely cause: Inconclusive`. Both now go through {@link traceWithPersistedSteps}.
 */

/** A tool/memory step in the shape shared by a live `trace` event and its durable
 *  persisted copy — so ONE builder covers both sources. */
interface PersistedStep {
    /** Host execution identity, when recorded by the writer. */
    runId?: string;
    category: string;
    label: string;
    args?: unknown;
    result?: unknown;
    isError?: boolean;
    durationMs?: number;
    /** `tool` steps: pre-trim byte size of the full result (the stored copy is capped). */
    resultBytes?: number;
    /** `tool` steps: the result the model saw was truncated. */
    truncated?: boolean;
    /** `llm` steps: token usage the gateway reported for the turn. */
    usage?: {
        prompt?: number;
        completion?: number;
        total?: number;
    };
    /** `llm` steps: OpenAI finish_reason. */
    finishReason?: string | null;
    /** `llm` steps: length of the assistant text the turn produced. */
    textChars?: number;
    /** `llm` steps: time-to-first-token. */
    ttftMs?: number;
}
/**
 * Identity of a step across the live trace and its durable copy: same category +
 * label + client timestamp. Lets a step present in BOTH be handled once, while a
 * prior run's step — present only in the messages — still counts.
 */
declare function stepSig(category: string, label: string, tsIso: string | undefined): string;
/**
 * Parse a persisted `role:'tool'` step message's metadata into a {@link PersistedStep}
 * plus its client timestamp. Null when the row isn't a well-formed step (so it is
 * never rendered as an assistant bubble or counted as a tool call).
 */
declare function parseStepMessage(metadata: string | null): {
    step: PersistedStep;
    tsIso?: string;
} | null;
/**
 * The FULL step + turn history of a conversation as trace events: the live
 * in-memory `trace` plus every durable step row the messages carry that the trace
 * doesn't already hold (deduped by {@link stepSig}). Ordered by timestamp so a
 * reader sees the run in sequence.
 *
 * Feed this — not the bare `trace` — to `computeBrainDiagnostics` so a reloaded or
 * resumed chat reports the tool calls it actually made.
 *
 * `persistStep` stores the diagnostics scalars alongside each step — the pre-trim
 * `resultBytes` + `truncated` flag on a tool step, and `usage` / `finishReason` /
 * `textChars` on an `llm` turn — so a recovered run reports the same tool counts,
 * payload sizes, token peaks and finish reasons a live one does. Only the step
 * RESULT payload is lossy (capped at `STEP_RESULT_CAP` in the stored copy).
 */
declare function traceWithPersistedSteps(messages: BrainMessage[], trace: BrainTraceEvent[]): BrainTraceEvent[];

export { type DispatchRefusal as D, type PersistedStep as P, type RunFinding as R, type StaffingSummary as S, type RunFindingsReport as a, type RunView as b, type RunFindingKind as c, type RunFindingDetector as d, type RunFindingEvidence as e, type RunFindingEvidenceNote as f, type RunFindingSeverity as g, type RunFindingsFile as h, type RunFindingsSummary as i, type RunFindingsTurn as j, type RunTurnKind as k, type RoutingByRole as l, type PersonaSubagent as m, formatDispatchRefusals as n, formatStaffingSummary as o, isDispatchTool as p, parseStepMessage as q, stepSig as r, staffingSummaryInTrace as s, traceWithPersistedSteps as t, workFiledNotStaffedVerdict as w };
