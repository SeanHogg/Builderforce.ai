import { initialWorld } from './worldModel.js';
import { reduceWorld } from './state.js';
import { PROTOCOL_VERSION, type ProtocolBody } from './protocol.js';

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
