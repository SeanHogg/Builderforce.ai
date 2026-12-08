/**
 * Publish a launched workforce's agents into the run store the 3D room's stations read, under
 * `agentRunKey(sessionId, agentId)` — so the room, the isometric Agent World and the accessible list all show one state.
 *
 * `publishWorkforceRuns` subscribes to the workforce's own event stream (the stream every view reduces) and writes a cell
 * only when an agent's state CHANGED. The returned function stops publishing and clears every cell it wrote, so a stopped
 * workforce leaves its stations idle rather than frozen on its last state.
 */
import { applyRemoteRun, type BrainRunSnapshot, type RunKey } from '@seanhogg/builderforce-brain-embedded';
import { workforceStatus } from '@builderforce/agent-workforce';
import { agentRunKey } from '@/lib/canvas/agentRunState';
import type { LaunchedWorkforce } from './browserWorkforces';
import { runSnapshotFor, workforceAgentReadings, type AgentRunReading } from './workforceRunSnapshots';

/** Where snapshots are written: the Brain run store's mirror writer by default; a test hands its own. */
export interface RunCellWriter {
  write(key: RunKey, snapshot: BrainRunSnapshot): void;
}

export const runStoreWriter: RunCellWriter = { write: applyRemoteRun };

const sameReading = (a: AgentRunReading | undefined, b: AgentRunReading) => a?.state === b.state && a.tool === b.tool && a.error === b.error;

export function publishWorkforceRuns(
  launched: Pick<LaunchedWorkforce, 'org' | 'workforce'>,
  sessionId: string,
  writer: RunCellWriter = runStoreWriter,
  now: () => number = Date.now,
): () => void {
  const { org, workforce } = launched;
  const published = new Map<string, AgentRunReading>();
  const publish = () => {
    const readings = workforceAgentReadings(workforceStatus(org, workforce), workforce.events.history());
    for (const [agentId, reading] of Object.entries(readings)) {
      if (sameReading(published.get(agentId), reading)) continue;
      published.set(agentId, reading);
      writer.write(agentRunKey(sessionId, agentId), runSnapshotFor(reading, now()));
    }
  };
  publish();
  const off = workforce.events.subscribe(publish);
  return () => {
    off();
    for (const agentId of published.keys()) writer.write(agentRunKey(sessionId, agentId), runSnapshotFor({ state: 'idle' }, now()));
    published.clear();
  };
}
