import { initialWorld } from './worldModel.js';
import { reduceWorld } from './state.js';
import { PROTOCOL_VERSION, type ProtocolBody, type ProtocolEvent } from './protocol.js';
import type { WorldState } from './worldModel.js';

export interface AttributedCommit {
  sha: string;
  title: string;
  at: string;
  refs: readonly string[];
  /** Agent identities reported by commit trailers or the session that made the commit. */
  agentIds?: readonly string[];
}

/** Replay has its own ordered event stream and starts from an empty world. */
export function replayWorldHistory(commits: readonly AttributedCommit[]) {
  let state = initialWorld();
  let seq = 0;
  for (const commit of commits) {
    const ts = Date.parse(commit.at);
    if (!Number.isFinite(ts)) continue;
    const apply = (event: ProtocolBody) => {
      state = reduceWorld(state, { ...event, v: PROTOCOL_VERSION, ts, seq: ++seq, stream: 'git' });
    };
    for (const agentId of new Set(commit.agentIds)) {
      apply({ type: 'agent.joined', agentId, role: agentId, source: 'acp' });
      apply({ type: 'agent.status', agentId, state: 'executing', task: commit.title, newRun: true });
      for (const path of commit.refs) apply({ type: 'file.changed', agentId, path });
    }
  }
  return state;
}

/** The world as it was at `at` (ms): the log's events stamped at or before it, folded in the log's (stream, seq) order. */
export function worldAt(events: readonly ProtocolEvent[], at: number, base = initialWorld()): WorldState {
  let state = base;
  for (const event of events) if (event.ts <= at) state = reduceWorld(state, event);
  return state;
}
