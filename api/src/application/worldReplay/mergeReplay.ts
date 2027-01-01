/**
 * World replay — the merge: what each lane read becomes one page of ordered World events. Pure, so the order, the page
 * boundary and the `seq` are tested without a database.
 */
import { PROTOCOL_VERSION, type ProtocolEvent } from '@builderforce/agent-world/replay-page';
import { actorWorldId } from './replayActors';
import { microsOf, type ReplayCursor } from './replayKeyset';
import type { LaneRead, ReplayRecord } from './replayModel';

export interface LaneRecord extends ReplayRecord {
  lane: number;
}

export interface MergedRecords {
  records: LaneRecord[];
  /** Where the next page begins. */
  next: Omit<ReplayCursor, 'seq'>;
  /** Whether there is more to read now. */
  more: boolean;
}

/**
 * The first `limit` records of every lane's, each lane having been asked for `limit + 1`. `horizon` is the end of what was
 * asked for; a lane that is only complete before an earlier instant moves it, and the next page goes on from there.
 */
export function mergeLanes(reads: readonly LaneRead[], limit: number, horizon: string): MergedRecords {
  const complete = reads.reduce((end, read) => (read.completeBefore !== undefined && read.completeBefore < end ? read.completeBefore : end), horizon);
  const all = reads
    .flatMap((read, lane) => read.records.map((record) => ({ ...record, lane })))
    .filter((record) => record.at < complete)
    // Each lane is in order already and the sort is stable, so ids are never compared across lanes.
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.lane - b.lane));
  const records = all.slice(0, limit);
  const last = records.at(-1);
  if (all.length > limit && last) return { records, next: { at: last.at, lane: last.lane, id: last.id }, more: true };
  return { records, next: { at: complete, lane: -1, id: '' }, more: complete < horizon };
}

/**
 * The records as events. A record's `seq` is its time in µs, or one more than the event before it: increasing, and the same
 * whichever page it is read on. Who joins is told on a stream beside it, so that what a page repeats about its actors does
 * not number the records differently.
 */
export function toEvents(stream: string, records: readonly ReplayRecord[], names: ReadonlyMap<string, string>, after: number): { events: ProtocolEvent[]; seq: number } {
  const events: ProtocolEvent[] = [];
  const present = new Set<string>();
  let seq = after;
  for (const record of records) {
    const agentId = actorWorldId(record.actor);
    const ts = Math.floor(microsOf(record.at) / 1000);
    const stamp = (own: string) => ({ v: PROTOCOL_VERSION, seq, ts, stream: own });
    let joining = !present.has(agentId);
    for (const body of record.bodies(agentId)) {
      seq = Math.max(microsOf(record.at), seq + 1);
      if (joining) {
        joining = false;
        present.add(agentId);
        events.push({ type: 'agent.joined', agentId, role: record.actor.kind, name: names.get(agentId) ?? agentId, source: 'workforce', ...stamp(`${stream}:actors`) });
      }
      events.push({ ...body, ...stamp(stream) });
    }
  }
  return { events, seq };
}
