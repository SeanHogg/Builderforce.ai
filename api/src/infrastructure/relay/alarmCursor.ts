/**
 * The alarm-and-cursor state machine every alarm-driven Durable Object runs on.
 *
 * `AnalysisRunnerDO` (a repo-analysis pipeline, one stage per tick) and `CloudRunnerDO` (a cloud
 * run, one LLM step per tick) each kept their own copy of the same four moves: read the
 * cursor, write it, arm the next alarm (now, or after a delay), and drop both when the work is
 * done. Each is one named operation here, so the persistence order and the alarm arithmetic
 * are written once, and a DO says only WHAT its cursor holds and WHEN its next tick is due.
 *
 * `saveAndArm` is the one durable hand-off between ticks: the cursor is stored BEFORE the alarm
 * is set, so a tick that is evicted between the two finds its state and a missing alarm
 * (recoverable by the owner's reaper) and never an alarm with no state behind it.
 */

/** The slice of `DurableObjectStorage` a cursor needs. */
export interface AlarmStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  setAlarm(scheduledTime: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export const CURSOR_KEY = 'cursor';

export interface AlarmCursor<C> {
  /** The stored cursor, or null when there is none (never started, or finished). */
  load(): Promise<C | null>;
  /** Store the cursor without touching the alarm. */
  save(cursor: C): Promise<void>;
  /** Arm the next tick: now, or `delayMs` from now. */
  arm(delayMs?: number): Promise<void>;
  /** Store the cursor, then arm the next tick. */
  saveAndArm(cursor: C, delayMs?: number): Promise<void>;
  /** Delete the stored cursor only. */
  drop(): Promise<void>;
  /** Cancel the pending alarm only. */
  disarm(): Promise<void>;
  /** Delete the cursor, then cancel the alarm: the work is done. */
  clear(): Promise<void>;
}

/** `storage` is read on every call, so a DO can hand over `() => this.state.storage` before its own state exists. */
export function createAlarmCursor<C>(
  storage: () => AlarmStorage,
  key: string = CURSOR_KEY,
  now: () => number = Date.now,
): AlarmCursor<C> {
  const cursor: AlarmCursor<C> = {
    async load() {
      return (await storage().get<C>(key)) ?? null;
    },
    async save(value) {
      await storage().put(key, value);
    },
    async arm(delayMs = 0) {
      await storage().setAlarm(now() + delayMs);
    },
    async saveAndArm(value, delayMs = 0) {
      await cursor.save(value);
      await cursor.arm(delayMs);
    },
    async drop() {
      await storage().delete(key);
    },
    async disarm() {
      await storage().deleteAlarm();
    },
    async clear() {
      await cursor.drop();
      await cursor.disarm();
    },
  };
  return cursor;
}
