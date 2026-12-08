/**
 * Publish a launched workforce's agents into the run store the 3D room's stations read, under
 * `agentRunKey(sessionId, agentId)` — so the room, the isometric Agent World and the accessible list all show one state.
 *
 * `publishWorkforceRuns` subscribes to the workforce's own event stream (the stream every view reduces) and writes a cell
 * only when an agent's state CHANGED. The returned function stops publishing and clears every cell it wrote, so a stopped
 * workforce leaves its stations idle rather than frozen on its last state.
 */
import { applyRemoteRun, type BrainRunSnapshot, type RunKey } from '@seanhogg/builderforce-brain-embedded';
import { workforceLiveStatus, type WorkforceEvent } from '@builderforce/agent-workforce';
import { createStreamTracker } from '@builderforce/agent-world/stream';
import { agentRunKey } from '@/lib/canvas/agentRunState';
import type { LaunchedWorkforce } from './browserWorkforces';
import { foldRunTail, runSnapshotFor, runTailsOf, workforceAgentReadingsFromTails, type AgentRunReading } from './workforceRunSnapshots';

/** Where snapshots are written: the Brain run store's mirror writer by default; a test hands its own. */
export interface RunCellWriter {
  write(key: RunKey, snapshot: BrainRunSnapshot): void;
}

export const runStoreWriter: RunCellWriter = { write: applyRemoteRun };

/** The workforce published under each room session, so a station can send its controls to it (`workforceAgentControl.ts`). */
const publishedBySession = new Map<string, Pick<LaunchedWorkforce, 'org' | 'workforce'>>();

/** The workforce whose agents the room session shows, when one is published. */
export const publishedWorkforceFor = (sessionId: string): Pick<LaunchedWorkforce, 'org' | 'workforce'> | undefined => publishedBySession.get(sessionId);

const sameReading = (a: AgentRunReading | undefined, b: AgentRunReading) => a?.state === b.state && a.tool === b.tool && a.error === b.error;

export function publishWorkforceRuns(
  launched: Pick<LaunchedWorkforce, 'org' | 'workforce'>,
  sessionId: string,
  writer: RunCellWriter = runStoreWriter,
  now: () => number = Date.now,
): () => void {
  const { org, workforce } = launched;
  const published = new Map<string, AgentRunReading>();
  // Each agent's current-run tail, kept per event (bounded): a reading never rescans the whole history. The live status
  // (assignments + approvals) is read, not the whole `workforceStatus`, which also scans the history for fields a station never reads.
  const tails = runTailsOf(workforce.events.history());
  // Stream continuity (shared with the Agent World store): a live event that skips numbers means the history changed silently,
  // so the index is rebuilt from the history rather than left stale. `restore` is told explicitly, since it need not jump `seq`.
  const stream = createStreamTracker();
  stream.seed(workforce.events.history());
  const rebuildTails = (events: readonly WorkforceEvent[]) => {
    tails.clear();
    for (const [agentId, tail] of runTailsOf(events)) tails.set(agentId, tail);
  };
  const publish = () => {
    const readings = workforceAgentReadingsFromTails(workforceLiveStatus(org, workforce), tails);
    for (const [agentId, reading] of Object.entries(readings)) {
      if (sameReading(published.get(agentId), reading)) continue;
      published.set(agentId, reading);
      writer.write(agentRunKey(sessionId, agentId), runSnapshotFor(reading, now()));
    }
  };
  publishedBySession.set(sessionId, launched);
  publish();
  const off = workforce.events.subscribe((event) => {
    const plan = stream.observe(event, () => workforce.events.history());
    if (plan.rebuild) rebuildTails(plan.events);
    else foldRunTail(tails, event);
    publish();
  });
  const offRestore = workforce.events.onRestore(() => {
    const history = workforce.events.history();
    stream.seed(history);
    rebuildTails(history);
    publish();
  });
  return () => {
    off();
    offRestore();
    if (publishedBySession.get(sessionId) === launched) publishedBySession.delete(sessionId);
    for (const agentId of published.keys()) writer.write(agentRunKey(sessionId, agentId), runSnapshotFor({ state: 'idle' }, now()));
    published.clear();
  };
}
