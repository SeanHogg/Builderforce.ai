/**
 * The CLOUD schedule host (Agent World phase F): the {@link ScheduleHost} a scheduled cloud run hands the runtime's
 * manifest scheduler, so the headless container's board fires the app's due triggers once (`runDue()`) instead of
 * arming the tab's timers. A browser tab keeps `browserScheduleHost` (a Web Lock and `localStorage`); here:
 *
 *  - the LOCK is the container's own: it is the only owner of its board, so the lease is held from the start;
 *  - the CURSORS (each trigger's last fire) live on the session row — the container starts with empty storage —
 *    loaded once before the scheduler is built and saved after every write (`GET|PUT
 *    /api/creation-sessions/:id/schedule/cursors`, `creationSessionScheduleApi.ts`). Only the cursors of the
 *    scheduler's current triggers are saved, so an edited or removed trigger's cursor lapses;
 *  - a failed save is never swallowed: `flush()` rejects with it, and the run reports failed.
 *
 * The page learns it is a cloud run from the scheduled-run URL (`scheduledPlay.ts`): the board enters the run
 * ({@link enterCloudScheduledRun}) before Play, the browser run's schedule (`browserJobs.ts`) builds its scheduler
 * with this host and publishes it ({@link publishCloudSchedule}), and the scheduled Play calls
 * {@link runCloudScheduleDue} once Play has settled.
 */
import type { ScheduleHost } from '@seanhogg/builderforce-webcontainers/app';

/** Where the cursors are kept — the session's cursor endpoints in the app. */
export interface ScheduleCursorStore {
  load(): Promise<Record<string, number>>;
  save(cursors: Record<string, number>): Promise<void>;
}

export interface CloudScheduleHost extends ScheduleHost {
  /** Settles once every write so far is saved; rejects with the first save that failed. */
  flush(): Promise<void>;
  /** Give up the lease (no fire starts after it) and wait for the pending save. */
  release(): Promise<void>;
}

export interface CloudScheduleHostOptions {
  store: ScheduleCursorStore;
  onError: ScheduleHost['onError'];
  onSkip?: ScheduleHost['onSkip'];
  now?: () => Date;
}

/** The fencing token of the container's lease — it is never contended, so it never advances. */
const CLOUD_FENCE = 1;

/** Build the host: loads the session's cursors first (a load that fails rejects — the run cannot know what is due). */
export async function cloudScheduleHost(options: CloudScheduleHostOptions): Promise<CloudScheduleHost> {
  const kept = new Map(Object.entries(await options.store.load()));
  /** The keys the scheduler asked about: its current triggers. */
  const live = new Set<string>();
  let released = false;
  let saving: Promise<void> = Promise.resolve();
  let queued = false;
  let failure: { error: unknown } | null = null;

  const snapshot = (): Record<string, number> => {
    const cursors: Record<string, number> = {};
    for (const key of live) {
      const ms = kept.get(key);
      if (ms !== undefined) cursors[key] = ms;
    }
    return cursors;
  };

  /** Coalesce writes: one save queued at a time, taking the cursors as they are when it runs. */
  const queueSave = () => {
    if (queued) return;
    queued = true;
    saving = saving.then(async () => {
      queued = false;
      try {
        await options.store.save(snapshot());
      } catch (error) {
        failure ??= { error };
      }
    });
  };

  const lease: ScheduleHost['lease'] = {
    get state(): ScheduleHost['lease']['state'] {
      return released ? { kind: 'owned-elsewhere' } : { kind: 'owner', fencingToken: CLOUD_FENCE };
    },
    // Already the owner, and nobody else can take the container's lease: there is no transfer to wait for.
    onOwner: () => undefined,
    release: () => { released = true; },
    assertFence: (token) => !released && token === CLOUD_FENCE,
  };

  return {
    lease,
    cursors: {
      read(key) {
        live.add(key);
        return kept.get(key);
      },
      write(key, ms) {
        if (released) return false;
        live.add(key);
        kept.set(key, ms);
        queueSave();
        return true;
      },
    },
    ...(options.now ? { now: options.now } : {}),
    onError: options.onError,
    ...(options.onSkip ? { onSkip: options.onSkip } : {}),
    async flush() {
      await saving;
      if (failure) throw failure.error;
    },
    async release() {
      lease.release();
      await saving;
    },
  };
}

/* ── The page's cloud run ─────────────────────────────────────────────────────────────────────── */

/** What the browser run's schedule publishes for the scheduled Play to drive. */
export interface CloudSchedule {
  /** Fire every due trigger once, save the cursors, and say how many fired and which failed. */
  runDue(): Promise<CloudScheduleDue>;
}

export interface CloudScheduleDue {
  /** False when the app declares no schedule (nothing was published). */
  scheduled: boolean;
  fired: number;
  /** `<trigger id>: <reason>` for every fire that failed. */
  failures: string[];
}

let cloudRun: { sessionId: string } | null = null;
let published: CloudSchedule | null = null;

/** Mark this page as a scheduled cloud run of `sessionId`: the run's schedule is built with the cloud host. */
export function enterCloudScheduledRun(sessionId: string): void {
  cloudRun = { sessionId };
}

/** The cloud run this page is, or null for an interactive tab. */
export function cloudScheduledRun(): { sessionId: string } | null {
  return cloudRun;
}

/** Publish the run's schedule; returns the unpublish (a no-op once another replaced it). */
export function publishCloudSchedule(schedule: CloudSchedule): () => void {
  published = schedule;
  return () => {
    if (published === schedule) published = null;
  };
}

/** Run the published schedule's due work once; an app without a schedule fires nothing. */
export async function runCloudScheduleDue(): Promise<CloudScheduleDue> {
  if (!published) return { scheduled: false, fired: 0, failures: [] };
  return published.runDue();
}

/** For tests: forget the page's cloud run and its schedule. */
export function resetCloudScheduledRun(): void {
  cloudRun = null;
  published = null;
}
