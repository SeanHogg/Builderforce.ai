/**
 * The log of one chat's runs while its World is open: every fact of the run (`worldRunFacts.ts`) once, as an event with its
 * own increasing `seq` and the time it happened, so the timeline can be scrubbed back to any of them. Bounded; what falls
 * out of it is kept folded (agent-world's `ReplayLog`).
 */
import { appendReplay, emptyReplayLog, PROTOCOL_VERSION, type ProtocolBody, type ReplayLog } from '@builderforce/agent-world';
import { RUN_STATE_FACT, type RunFact } from './worldRunFacts';

/** How many events a World remembers one by one. */
export const WORLD_RUN_LOG_LIMIT = 5_000;

/** The run going on: whose it is, and the kernel's name for it when it has one. */
export interface ObservedRun { agentId: string; id?: string }

export interface WorldRunLog {
  get(): ReplayLog;
  subscribe(listener: () => void): () => void;
  /** Record what is new in `facts` since the last call, and a new run's start. `run` is absent while none is going on. Never during a render. */
  observe(facts: readonly RunFact[], now?: number, run?: ObservedRun): void;
}

const timeOf = (fact: RunFact): number | undefined => (fact.ts !== undefined && Number.isFinite(fact.ts) ? fact.ts : undefined);

export function createWorldRunLog(stream: string, limit = WORLD_RUN_LOG_LIMIT): WorldRunLog {
  let log = emptyReplayLog();
  let seq = 0;
  let last = -Infinity;
  /** The facts of the last observation, and what each said. */
  let known = new Map<string, { said: string; end?: ProtocolBody }>();
  let standing: string | undefined;
  /** The run of the last observation. */
  let running: ObservedRun | undefined;
  const listeners = new Set<() => void>();

  const append = (body: ProtocolBody, at: number) => {
    // Time never runs back in the log: a step is reported just after it happened, and a fold up to a time must take a prefix.
    last = Math.max(last, at);
    log = appendReplay(log, { ...body, v: PROTOCOL_VERSION, seq: ++seq, ts: last, stream }, limit);
  };

  /** The first look at a run that may have been going for a while: what has a time keeps it, the rest was so from the start. */
  const begin = (facts: readonly RunFact[], now: number) => {
    const start = facts.reduce((earliest, fact) => Math.min(earliest, timeOf(fact) ?? now), now);
    const timed = facts.map((fact) => ({ fact, at: timeOf(fact) ?? start }));
    for (const { fact, at } of timed.sort((a, b) => a.at - b.at)) append(fact.body, at);
  };

  const advance = (facts: readonly RunFact[], now: number, place: string | undefined) => {
    const present = new Set(facts.map((fact) => fact.key));
    for (const [key, fact] of known) if (fact.end && !present.has(key)) append(fact.end, now);
    let stateChanged = false;
    for (const fact of facts) {
      const changed = known.get(fact.key)?.said !== JSON.stringify(fact.body);
      if (changed && fact.key === RUN_STATE_FACT) stateChanged = true;
      // A new state cleared where the agent stands, and a call that ended uncovers the one before it: say again where it is.
      const again = fact.key === place && (stateChanged || place !== standing);
      if (changed) append(fact.body, known.has(fact.key) ? now : timeOf(fact) ?? now);
      else if (again) append(fact.body, now);
    }
  };

  /** A run begins on a chat that already ran: its agent's files start afresh, as the reducer does for any new run. */
  const startRun = (run: ObservedRun | undefined, now: number) => {
    if (run && known.size && (!running || (run.id && running.id && run.id !== running.id))) append({ type: 'agent.status', agentId: run.agentId, newRun: true }, now);
    running = run;
  };

  return {
    get: () => log,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    observe(facts, now = Date.now(), run) {
      const before = log;
      startRun(run, now);
      if (!facts.length) return;
      const place = facts.filter((fact) => fact.stands).at(-1)?.key;
      if (known.size) advance(facts, now, place);
      else begin(facts, now);
      known = new Map(facts.map((fact) => [fact.key, { said: JSON.stringify(fact.body), ...(fact.end ? { end: fact.end } : {}) }]));
      standing = place;
      if (log !== before) for (const listener of [...listeners]) listener();
    },
  };
}
