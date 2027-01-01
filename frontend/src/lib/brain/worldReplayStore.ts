/**
 * The recorded activity a World can be scrubbed back to, read a UTC day at a time and only as far into the day as somebody
 * looked. A day starts from the people and agents at rest, so no earlier day is needed to show it. No React.
 */
import type { ProtocolEvent, WorldReplayDay, WorldReplayPage, WorldReplaySource } from '@builderforce/agent-world';
import type { WorldReplayQuery } from '../worldReplayApi';

const DAY_MS = 86_400_000;
/** The days kept; the one looked at longest ago goes first. */
const DAYS_KEPT = 4;
/** How soon a day that reaches the present is read on, and how soon a read that failed is tried again. */
const REFRESH_MS = 15_000;
const RETRY_MS = 5_000;

export interface ReplayDayWindow {
  from: number;
  events: readonly ProtocolEvent[];
  /** Every event before this time has been read. */
  through: number;
  sources: readonly WorldReplaySource[];
  /** What is left of the day where full detail has ended. */
  days: readonly WorldReplayDay[];
  loading: boolean;
  /** Why the last read failed, until one succeeds. */
  error?: Error;
}

interface DayState extends ReplayDayWindow {
  cursor?: string;
  /** The last page said there was nothing more to read then. */
  ended: boolean;
  readAt: number;
  /** The read that last wrote it; 0 before the first. */
  reader: number;
}

export interface WorldReplayStore {
  /** The day `at` is in, as far as it has been read. Safe to call during a render: reading on starts after it. */
  day(at: number): ReplayDayWindow;
  /** Every day `from` up to `to` touches, as far as it has been read. The first one not read yet is read on; the rest wait for it. */
  range(from: number, to: number): readonly ReplayDayWindow[];
  /** Let a day that failed be read again at the next look. */
  retry(): void;
  subscribe(listener: () => void): () => void;
  /** Changes whenever a day does. */
  version(): number;
}

const freshDay = (from: number): DayState => ({ from, events: [], through: from, sources: [], days: [], loading: false, ended: false, readAt: -Infinity, reader: 0 });

/** Whether `state` has to be read on to show `at`, and may be now. */
function wanted(state: DayState, at: number, now: number): boolean {
  if (state.loading || state.through >= state.from + DAY_MS || (state.readAt > -Infinity && state.through > at)) return false;
  if (state.error) return now - state.readAt >= RETRY_MS;
  // A day that reaches the present ends where the present was: there is more once some time has passed.
  return !state.ended || now - state.readAt >= REFRESH_MS;
}

const withPage = (state: DayState, page: WorldReplayPage, now: number): DayState => ({
  ...state, events: [...state.events, ...page.events], through: page.through, cursor: page.cursor, ended: !page.more, readAt: now,
  sources: page.sources, days: [...state.days, ...page.days], error: undefined,
});

export function createWorldReplayStore(read: (query: WorldReplayQuery) => Promise<WorldReplayPage>, clock: () => number = Date.now): WorldReplayStore {
  const days = new Map<number, DayState>();
  const listeners = new Set<() => void>();
  let version = 0;
  let kept = DAYS_KEPT;

  let readers = 0;

  const put = (state: DayState) => {
    days.set(state.from, state);
    changed();
  };
  /** A day dropped while it was being read stays dropped, and one looked at again since then belongs to its new read. */
  const owns = ({ from, reader }: DayState) => days.get(from)?.reader === reader;

  async function load(from: number, at: number): Promise<void> {
    const found = days.get(from);
    if (!found || !wanted(found, at, clock())) return;
    let state: DayState = { ...found, reader: ++readers };
    put({ ...state, loading: true });
    try {
      do {
        const page = await read({ from, to: from + DAY_MS, ...(state.cursor ? { cursor: state.cursor } : {}) });
        if (!owns(state)) return;
        state = withPage(state, page, clock());
        // Shown page by page; the day stays marked as loading until the time asked for is reached.
        put({ ...state, loading: !state.ended && state.through <= at });
      } while (!state.ended && state.through <= at && owns(state));
    } catch (caught) {
      // The client has reported it; here it is shown with the day, and the next look at the day tries again.
      if (owns(state)) put({ ...state, loading: false, error: caught instanceof Error ? caught : new Error(String(caught)), readAt: clock() });
    }
  }

  const changed = () => {
    version += 1;
    for (const listener of [...listeners]) listener();
  };

  /** The day `at` is in, now the one looked at last: to the end of the order days are dropped in. */
  const look = (at: number): DayState => {
    const from = Math.floor(at / DAY_MS) * DAY_MS;
    const state = days.get(from) ?? freshDay(from);
    days.delete(from);
    days.set(from, state);
    for (const oldest of days.keys()) {
      if (days.size <= kept) break;
      days.delete(oldest);
    }
    return state;
  };
  const readOn = (state: DayState, at: number) => { queueMicrotask(() => { void load(state.from, at); }); };

  return {
    day(at) {
      const state = look(at);
      if (wanted(state, at, clock())) readOn(state, at);
      return state;
    },
    range(from, to) {
      const now = clock();
      // All of the range is kept, however many days it is (a week where the viewer is touches eight).
      kept = Math.max(DAYS_KEPT, Math.ceil((to - from) / DAY_MS) + 1);
      const list: DayState[] = [];
      let busy = false;
      for (let at = from; at < to; at = Math.floor(at / DAY_MS) * DAY_MS + DAY_MS) {
        const state = look(at);
        const last = Math.min(to, state.from + DAY_MS) - 1;
        const wants = wanted(state, last, now);
        if (wants && !busy) readOn(state, last);
        busy ||= wants || state.loading;
        // Said as loading from the first look, before anything has been asked.
        list.push(wants ? { ...state, loading: true } : state);
      }
      return list;
    },
    retry() {
      let any = false;
      for (const [from, state] of days) if (state.error) { days.set(from, { ...state, error: undefined, readAt: -Infinity }); any = true; }
      if (any) changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    version: () => version,
  };
}
