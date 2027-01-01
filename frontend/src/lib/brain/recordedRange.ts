/** What the World's timeline is told of a recorded range, from the days read of it (`worldReplayStore.ts`). Pure. */
import type { ProtocolEvent } from '@builderforce/agent-world';
import type { RecordedMoment, RecordedRange, ReplayRange } from '@builderforce/knowledge-graph-view';
import type { ReplayDayWindow } from './worldReplayStore';

const known = new WeakMap<readonly ProtocolEvent[], readonly RecordedMoment[]>();

/** Who did something when, once per moment. What a day opens with (who was already at work) is not something that happened then. */
function momentsOf({ events, from }: Pick<ReplayDayWindow, 'events' | 'from'>): readonly RecordedMoment[] {
  const hit = known.get(events);
  if (hit) return hit;
  const moments: RecordedMoment[] = [];
  const last = new Map<string, number>();
  for (const event of events) {
    if (!('agentId' in event) || !event.agentId || event.ts <= from || last.get(event.agentId) === event.ts) continue;
    last.set(event.agentId, event.ts);
    moments.push({ agentId: event.agentId, ts: event.ts });
  }
  known.set(events, moments);
  return moments;
}

export function recordedRange(days: readonly ReplayDayWindow[], { from, to }: ReplayRange): RecordedRange {
  const sources = days.flatMap((day) => day.sources.filter((source) => source.open));
  const detailFrom = sources.reduce((latest, source) => Math.max(latest, source.detailFrom ?? -Infinity), -Infinity);
  return {
    moments: days.flatMap((day) => momentsOf(day).filter(({ ts }) => ts >= from && ts < to)),
    ...(detailFrom > from ? { detailFrom } : {}),
    totals: days.flatMap((day) => day.days)
      .filter((row) => row.lastAt >= from && row.firstAt < to)
      .map(({ day, agentId, name, tool, calls }) => ({ day, agentId, name, tool, calls })),
    partial: sources.some((source) => source.partial === true),
    loading: days.some((day) => day.loading),
    failed: days.some((day) => day.error !== undefined),
  };
}
