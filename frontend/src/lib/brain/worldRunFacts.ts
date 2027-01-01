/**
 * What a chat run's snapshot says about the World, as ONE ordered list of facts. The live view folds the whole list on every
 * change; the run's log (`worldRunLog.ts`) records each fact once, when it first appears or changes. Both read this list, so
 * a scrubbed World is the one that was shown. Pure.
 */
import { fileToolKind, fileToolPath } from '@builderforce/agent-tools';
import { foldProtocol, type ProtocolBody, type WorldState } from '@builderforce/agent-world';
import type { BrainRunSnapshot, BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import { agentStateFromSnapshot } from '../canvas/agentRunState';
import { runChildBodies } from './worldRunChildren';
import type { PausedStatus } from './worldRunPause';

/** Where on the World a tool call works (`worldToolPlace` over the board's places); undefined ⇒ its file, if any. */
export type WorldToolPlaceOf = (tool: string, args: unknown) => string | undefined;

export interface RunFact {
  /** The same fact in the next list has the same key. */
  key: string;
  body: ProtocolBody;
  /** When it happened (ms), when the snapshot says. */
  ts?: number;
  /** What its disappearance from the list means; absent, nothing. */
  end?: ProtocolBody;
  /** It stands its agent somewhere, which a change of the agent's state undoes: the newest one is told again after it. */
  stands?: true;
}

/** The key of the run's own state, whose change is what {@link RunFact.stands} refers to. */
export const RUN_STATE_FACT = 'state';

export interface RunFactsInput {
  agentId: string;
  snapshot: BrainRunSnapshot;
  /** A run is going on (or waits on a person): its children are in the World. */
  inRun: boolean;
  held: readonly PausedStatus[];
  ask: { id: string; ts: number } | undefined;
  placeOf?: WorldToolPlaceOf;
}

/** One key per child fact: a child has at most one of each kind in a list. */
const childKey = (body: ProtocolBody): string =>
  `child:${body.type}:${'agentId' in body ? body.agentId : ''}:${body.type === 'agent.status' && body.state === undefined ? 'task' : ''}`;

function childFact(body: ProtocolBody): RunFact {
  const end: ProtocolBody | undefined = body.type === 'agent.joined' ? { type: 'agent.left', agentId: body.agentId, reason: 'finished' } : undefined;
  return { key: childKey(body), body, ...(end ? { end } : {}) };
}

/** A settled tool call: the call, and the file it wrote. */
function stepFacts(agentId: string, step: BrainTraceEvent, key: string, placeOf: WorldToolPlaceOf | undefined): RunFact[] {
  const kind = fileToolKind(step.label);
  const path = kind && fileToolPath(step.args);
  const place = placeOf?.(step.label, step.args);
  // On a board World (`placeOf`) every call counts, as the mockup's does: one naming no place clears the agent's place (its focus is cleared).
  if (!path && !place && !placeOf) return [];
  const ts = Date.parse(step.ts);
  const facts: RunFact[] = [{ key, ts, stands: true, body: { type: 'agent.tool', agentId, tool: step.label, phase: 'end', ...(path ? { path } : {}), ...(place ? { place } : {}) } }];
  if (path && kind !== 'read') facts.push({ key: `${key}:file`, ts, body: { type: 'file.changed', agentId, tool: step.label, path, change: kind === 'delete' ? 'delete' : 'edit' } });
  return facts;
}

function traceFacts(agentId: string, trace: readonly BrainTraceEvent[], placeOf: WorldToolPlaceOf | undefined): RunFact[] {
  // A step is known by its time and tool, not its index: the trace is bounded and drops its oldest.
  const seen = new Map<string, number>();
  return trace.flatMap((step) => {
    if (step.category !== 'tool' || step.isError) return [];
    const name = `step:${step.ts}:${step.label}`;
    const nth = seen.get(name) ?? 0;
    seen.set(name, nth + 1);
    return stepFacts(agentId, step, `${name}:${nth}`, placeOf);
  });
}

/** The call in flight, and the approval the run waits on. */
function presentFacts({ agentId, snapshot, ask, placeOf }: RunFactsInput): RunFact[] {
  const facts: RunFact[] = [];
  const { activity, pendingConfirm: pending } = snapshot;
  if (activity?.label) {
    // The live step carries only the board object its arguments name (`activity.objectId`, as soon as it has streamed in):
    // its place is that build's kiosk, else the one its tool alone names (a shell call, a board's only build).
    const place = placeOf?.(activity.label, activity.objectId ? { objectId: activity.objectId } : undefined);
    facts.push({ key: 'live', ts: activity.startedAt, stands: true, body: { type: 'agent.tool', agentId, tool: activity.label, phase: 'start', ...(place ? { place } : {}) } });
  }
  if (pending && ask) {
    // An approval waits where the paused call would work (M:1356): a shell command's at the Terminal.
    const place = placeOf?.(pending.name, pending.args);
    facts.push({
      key: `ask:${ask.id}`, ts: ask.ts, end: { type: 'agent.answered', askId: ask.id },
      body: { type: 'agent.waiting', kind: 'approval', agentId, askId: ask.id, question: pending.name, tool: pending.name, options: [], ...(place ? { place } : {}) },
    });
  }
  return facts;
}

export function worldRunFacts(input: RunFactsInput): RunFact[] {
  const { agentId, snapshot, inRun, held, placeOf } = input;
  return [
    { key: 'joined', body: { type: 'agent.joined', source: 'chat', role: 'chat', agentId } },
    { key: RUN_STATE_FACT, body: { type: 'agent.status', agentId, state: agentStateFromSnapshot(snapshot) } },
    // The run's delegated children join under it (a review's crew at the gate); a finished one has left, and once the run
    // has settled they all have.
    ...(inRun ? runChildBodies(agentId, snapshot.children ?? []).map(childFact) : []),
    ...held.map((status): RunFact => ({
      key: `paused:${status.agentId}`, ts: status.ts, body: status.body, end: { type: 'agent.status', agentId: status.agentId, paused: false },
    })),
    ...traceFacts(agentId, snapshot.trace, placeOf),
    ...presentFacts(input),
  ];
}

/** The World with the run in it, as it is now. */
export const foldRunFacts = (world: WorldState, facts: readonly RunFact[]): WorldState =>
  facts.reduce((state, fact, index) => foldProtocol(state, fact.body, { seq: index + 1, ts: fact.ts ?? 0 }), world);
