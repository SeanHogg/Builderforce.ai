import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PAUSE_LIMIT, type ProtocolBody, type WorldPause } from '@builderforce/agent-world';
import { getRunSnapshot, type BrainRunSnapshot, type RunChild, type RunKey } from '@seanhogg/builderforce-brain-embedded';
import { childAgentId } from './worldRunChildren';

/** One held agent's status, stamped when its pause began, so the timeline draws the span from there. */
export interface PausedStatus {
  agentId: string;
  body: ProtocolBody;
  ts: number;
}

const pausedSince = (snapshot: Pick<BrainRunSnapshot, 'paused' | 'pausedAt'>, now: number): number | undefined =>
  snapshot.paused ? snapshot.pausedAt ?? now : undefined;

const held = (agentId: string, ts: number): PausedStatus => ({ agentId, body: { type: 'agent.status', agentId, paused: true }, ts });

/**
 * The web world's paused agents: the run (`ownerAgentId`) and each of its running children whose own run is held by a Pause
 * (`snapshot.paused`, `runPause.ts`). Each is an `agent.status` with `paused`, stamped at its `pausedAt`.
 */
export function runPauseStatuses(ownerAgentId: string, snapshot: Pick<BrainRunSnapshot, 'paused' | 'pausedAt'>, children: readonly RunChild[], now = Date.now()): PausedStatus[] {
  const list: PausedStatus[] = [];
  const owner = pausedSince(snapshot, now);
  if (owner !== undefined) list.push(held(ownerAgentId, owner));
  for (const child of children) {
    if (child.state !== 'running') continue;
    const at = pausedSince(getRunSnapshot(child.key), now);
    if (at !== undefined) list.push(held(childAgentId(child), at));
  }
  return list;
}

/** The spans that ended between two readings: each agent held in `before` and no longer in `after`, closed at `now`. */
export function endedPauses(before: readonly PausedStatus[], after: readonly PausedStatus[], now: number): WorldPause[] {
  const still = new Set(after.map((status) => status.agentId));
  return before.filter((status) => !still.has(status.agentId)).map(({ agentId, ts }) => ({ agentId, from: ts, to: Math.max(ts, now) }));
}

/**
 * The paused spans of one run's agents for its timeline lanes. The web world is rebuilt from the run's snapshot on every change,
 * so a span would vanish the moment its pause ended: the ended ones are kept here (recorded after commit, never during render)
 * and dropped when a new run starts on the key (`run`); the open ones are the agents held now.
 */
export function usePauseSpans(run: string, now: readonly PausedStatus[]): readonly WorldPause[] {
  const [ended, setEnded] = useState<{ run: string; list: readonly WorldPause[] }>({ run, list: [] });
  const last = useRef<{ run: string; held: readonly PausedStatus[] }>({ run, held: [] });
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { run, held: now };
    if (before.run !== run) return;
    const closed = endedPauses(before.held, now, Date.now());
    if (closed.length) setEnded((kept) => ({ run, list: [...(kept.run === run ? kept.list : []), ...closed].slice(-PAUSE_LIMIT) }));
  }, [run, now]);
  return useMemo(() => [...(ended.run === run ? ended.list : []), ...now.map(({ agentId, ts }) => ({ agentId, from: ts }))], [ended, run, now]);
}

/** The run key behind a world agent of this run: the run itself (`ownerAgentId`) or one of its delegated children; null for any other. */
export function runKeyOfWorldAgent(agentId: string, ownerAgentId: string, runKey: RunKey | null, children: readonly RunChild[]): RunKey | null {
  if (agentId === ownerAgentId) return runKey;
  return children.find((child) => childAgentId(child) === agentId)?.key ?? null;
}
