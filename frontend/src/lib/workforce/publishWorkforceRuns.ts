/**
 * Publish a launched workforce's agents into the run store the 3D room's stations read, under
 * `agentRunKey(sessionId, agentId)` — so the room, the isometric Agent World and the accessible list all show one state.
 *
 * `publishWorkforceRuns` subscribes to the workforce's own event stream (the stream every view reduces) and writes a cell
 * only when an agent's state CHANGED. The returned function stops publishing and clears every cell it wrote, so a stopped
 * workforce leaves its stations idle rather than frozen on its last state.
 *
 * The same subscription carries the workforce's MESSAGES to the canvas Chat (phase D): every live event that is a chat
 * message (`workforceChatEntry`) and every step of the grant review go to the chat sink bound for the session
 * (`bindWorkforceChat`, the canvas's `useWorkforceChat`). One stream, read once, for the room and the chat.
 */
import { applyRemoteRun, type BrainRunSnapshot, type RunKey } from '@seanhogg/builderforce-brain-embedded';
import { workforceLiveStatus, type WorkforceEvent } from '@builderforce/agent-workforce';
import { createStreamTracker } from '@builderforce/agent-world/stream';
import { agentRunKey } from '@/lib/canvas/agentRunState';
import type { LaunchedWorkforce } from './browserWorkforces';
import { workforceChatEntry, workforceGrantsEntry, type WorkforceChatEntry } from './workforceChatEvents';
import { foldRunTail, runSnapshotFor, runTailsOf, workforceAgentReadingsFromTails, type AgentRunReading } from './workforceRunSnapshots';

/** Where snapshots are written: the Brain run store's mirror writer by default; a test hands its own. */
export interface RunCellWriter {
  write(key: RunKey, snapshot: BrainRunSnapshot): void;
}

export const runStoreWriter: RunCellWriter = { write: applyRemoteRun };

/** What the publisher reads of a launched workforce: its org and runtime, and its grant review when it has one. */
export type PublishedWorkforce = Pick<LaunchedWorkforce, 'org' | 'workforce'> & Partial<Pick<LaunchedWorkforce, 'grants'>>;

/** The workforce published under each room session, so a station or the chat can send its controls to it (`workforceAgentControl.ts`). */
const publishedBySession = new Map<string, PublishedWorkforce>();

/** The workforce whose agents the room session shows, when one is published. */
export const publishedWorkforceFor = (sessionId: string): PublishedWorkforce | undefined => publishedBySession.get(sessionId);

/** Where a session's chat hears its workforce's messages. */
export type WorkforceChatSink = (entry: WorkforceChatEntry, org: PublishedWorkforce['org']) => void;

const chatSinks = new Map<string, WorkforceChatSink>();
/** Per launched workforce, a key for its grant-review entries (one review per launch is said once). */
const launchKeys = new WeakMap<object, string>();
const launchKeyOf = (launched: PublishedWorkforce): string => {
  const known = launchKeys.get(launched);
  if (known) return known;
  const key = `${launched.org.name}:${crypto.randomUUID()}`;
  launchKeys.set(launched, key);
  return key;
};

/** The grant review's current step, as a chat entry (none when the workforce has no review). */
const grantsEntryOf = (launched: PublishedWorkforce): WorkforceChatEntry | null => {
  const gate = launched.grants;
  if (!gate) return null;
  return workforceGrantsEntry(launchKeyOf(launched), gate.active() ? 'active' : gate.state());
};

/**
 * Bind the session's chat to its workforce's messages: live events from now on, and the grant review's current step at
 * once (so a chat opened while the team waits for review says so). Returns the unbind.
 */
export function bindWorkforceChat(sessionId: string, sink: WorkforceChatSink): () => void {
  chatSinks.set(sessionId, sink);
  const launched = publishedBySession.get(sessionId);
  const grants = launched ? grantsEntryOf(launched) : null;
  if (launched && grants) sink(grants, launched.org);
  return () => {
    if (chatSinks.get(sessionId) === sink) chatSinks.delete(sessionId);
  };
}

const sameReading = (a: AgentRunReading | undefined, b: AgentRunReading) => a?.state === b.state && a.tool === b.tool && a.error === b.error;

export function publishWorkforceRuns(
  launched: PublishedWorkforce,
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
  const say = (entry: WorkforceChatEntry | null) => {
    if (entry) chatSinks.get(sessionId)?.(entry, org);
  };
  publishedBySession.set(sessionId, launched);
  publish();
  say(grantsEntryOf(launched));
  const off = workforce.events.subscribe((event) => {
    const plan = stream.observe(event, () => workforce.events.history());
    if (plan.rebuild) rebuildTails(plan.events);
    else foldRunTail(tails, event);
    publish();
    say(workforceChatEntry(event));
  });
  // Each step of the review (accepted, declined, failed) is said; `active` follows the activation that an Accept starts.
  const offGrants = launched.grants?.subscribe(() => say(grantsEntryOf(launched)));
  let live = true;
  void launched.grants?.activated().then(() => { if (live) say(grantsEntryOf(launched)); });
  const offRestore = workforce.events.onRestore(() => {
    const history = workforce.events.history();
    stream.seed(history);
    rebuildTails(history);
    publish();
  });
  return () => {
    live = false;
    off();
    offRestore();
    offGrants?.();
    if (publishedBySession.get(sessionId) === launched) publishedBySession.delete(sessionId);
    for (const agentId of published.keys()) writer.write(agentRunKey(sessionId, agentId), runSnapshotFor({ state: 'idle' }, now()));
    published.clear();
  };
}
