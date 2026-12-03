/**
 * The host's first-load trace, as `KnowledgeGraphSource.loadTrace` answers it (the VS Code
 * extension restates it as `KnowledgeLoadTrace` in `knowledgeProtocol.ts`): the latest calls the
 * view's first paint waited on, each with its phases, and the calls still running with the phase
 * they are in now. Read by the Diagnostics' First load section and the loading screen.
 */

/** How long the host's event loop was blocked while the call ran (ms). */
export interface LoadTraceLag { maxMs: number; p99Ms: number; meanMs: number }

export interface LoadTraceEntry {
    op: string;
    rootId?: string;
    /** Epoch ms. */
    startedAt: number;
    durationMs: number;
    outcome: 'ok' | 'null' | 'error';
    error?: string;
    phases: { phase: string; ms: number }[];
    /** What answered a load (`local`, `pack`, `server`, `not-here`). */
    via?: string;
    nodes?: number;
    edges?: number;
    sources?: number;
    truncated?: boolean;
    focus?: boolean;
    maxNodes?: number;
    count?: number;
    nearDuplicates?: number;
    /** What the host's graph bound cut (edges, findings, folded partition violations, payload estimate). */
    bounds?: string;
    /** Why the graph carries fewer edges/findings than it was built with. */
    boundReasons?: string[];
    hostLag?: LoadTraceLag;
}

export interface LoadTraceInFlight {
    op: string;
    rootId?: string;
    startedAt: number;
    /** The phases it is in now (a load reads partitions and the index at once). */
    phases: { phase: string; startedAt: number }[];
    hostLag?: LoadTraceLag;
}

/** What a root's "Keep it current" schedule says of itself (the host's `ReviewSchedule.diagnostics`); `active: false` ⇒ not running in this window. */
export type LoadTraceSchedule =
    | { active: false }
    | {
        active?: true;
        keep: string;
        /** The raw stored value as text, or `none`. */
        stored: string;
        memento: boolean;
        trusted: boolean;
        armed: 'commit' | 'night' | 'none';
        noRepository: boolean;
        lastSet?: { keep: string; at: number; error?: string };
        lastTrigger?: { at: number; kind: 'commit' | 'night'; outcome: string; error?: string; runOutcome?: 'done' | 'stopped' | 'failed' };
    };

/** `now` is the host's clock, so in-flight ages are measured on the clock that stamped them. */
export interface LoadTrace {
    now: number;
    entries: LoadTraceEntry[];
    inFlight: LoadTraceInFlight[];
    /** The newest lines of the host's persisted rolling log (oldest first), when the host keeps one. */
    log?: string[];
    /** The newest lines of the host's diagnostic journal (analysis cache decisions, Stop latency, schedule), oldest first. */
    journal?: string[];
    /** The host's heap line (used, limit, the session's five largest heap costs, the newest heap snapshot), when the host reports one. */
    heap?: string;
    /** The last-viewed root's schedule; absent on a host that does not report it. */
    schedule?: LoadTraceSchedule;
}

/** The host phases the loading screen names (`labels.loadPhases`); another phase shows as its id. */
export const LOAD_PHASES = ['partitions', 'index', 'nearDuplicates', 'build', 'pack', 'server', 'notHere'] as const;
export type LoadPhaseId = typeof LOAD_PHASES[number];
