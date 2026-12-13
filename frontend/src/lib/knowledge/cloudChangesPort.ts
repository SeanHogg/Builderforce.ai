/**
 * cloudChangesPort — the visualizer's `WorkingChangesPort` for a 100%-cloud user.
 *
 * With no local checkout there is no working tree to diff, so "what is the agent writing
 * right now" is read from the CLOUD record of what agents wrote: the project feed
 * `GET /api/runtime/projects/:id/file-changes` (latest change per ticket + path, and
 * whether a run is in flight). Hunks are loaded on demand from the ticket branch
 * (`/tasks/:id/file-content`, base + current) and diffed here with the app's one line diff.
 *
 * Framework-free: it polls only while something is subscribed AND the document is
 * visible, faster while a run is in flight, and a failed poll keeps the last set and
 * reports (never swallows).
 */
import type {
  WorkingChange, WorkingChangeHunk, WorkingChangeSet, WorkingChangesPort, WorkingChangeStatus,
} from '@builderforce/knowledge-graph-view';
import { runtimeApi, type ProjectFileChangeRow, type ProjectFileChangesResult } from '@/lib/builderforceApi';
import type { TaskFileContent } from '@/lib/taskWorkspaceTypes';
import { ticketHref } from '@/lib/ticketHref';
import { diffToHunks, tooLargeToDiff } from '@builderforce/code-editor/diff';
import { reportKnowledgeDegraded } from './webHost';

export const POLL_RUNNING_MS = 4_000;
export const POLL_IDLE_MS = 20_000;

export interface CloudChangesDeps {
  fetchChanges(projectId: number): Promise<ProjectFileChangesResult>;
  fetchContent(taskId: number, path: string): Promise<TaskFileContent>;
  /** Open a URL in a new browser tab. */
  openTab(url: string): void;
  report(what: string, error: unknown, context?: Record<string, unknown>): void;
  isVisible(): boolean;
  /** Subscribe to the document becoming visible/hidden; returns the unsubscribe. */
  onVisibilityChange(listener: () => void): () => void;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

export type CloudChangesPort = WorkingChangesPort & { dispose(): void };

const STATUS: Record<ProjectFileChangeRow['change'], WorkingChangeStatus> = {
  created: 'added',
  modified: 'modified',
  deleted: 'deleted',
};

/** The graph's spelling of a repo path: posix, no leading `./` or `/`. */
export function graphPath(path: string): string {
  return path.trim().replace(/\\/g, '/').replace(/^(\.\/|\/)+/, '');
}

const timeOf = (iso: string): number => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
};

const defaultDeps: CloudChangesDeps = {
  fetchChanges: (projectId) => runtimeApi.projectFileChanges(projectId),
  fetchContent: (taskId, path) => runtimeApi.taskFileContent(taskId, path),
  openTab: (url) => { window.open(url, '_blank', 'noopener'); },
  report: reportKnowledgeDegraded,
  isVisible: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  onVisibilityChange: (listener) => {
    if (typeof document === 'undefined') return () => {};
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  },
  setTimer: (run, ms) => setTimeout(run, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createCloudChangesPort(projectId: number, overrides: Partial<CloudChangesDeps> = {}): CloudChangesPort {
  const deps: CloudChangesDeps = { ...defaultDeps, ...overrides };
  const listeners = new Set<() => void>();
  /** graph path → the newest change row (its raw repo path is what the ticket branch is read by). */
  let rows = new Map<string, { raw: string; row: ProjectFileChangeRow }>();
  /** Line counts learned when a file's hunks were loaded. */
  const counts = new Map<string, { added: number; removed: number }>();
  let set: WorkingChangeSet | null = null;
  let running = false;
  let writes = 0;
  let newestSeen: number | null = null;
  let timer: unknown = null;
  let polling = false;
  let disposed = false;
  let stopVisibility: (() => void) | null = null;

  const build = (): WorkingChangeSet => {
    const files: WorkingChange[] = [...rows.entries()]
      .sort((a, b) => timeOf(b[1].row.createdAt) - timeOf(a[1].row.createdAt))
      .map(([path, { row }]) => ({
        path,
        status: STATUS[row.change] ?? 'modified',
        ...(counts.get(path) ?? {}),
        agent: row.agent,
        ticketId: row.taskId,
        at: row.createdAt,
      }));
    return { files, running, writes, origin: 'cloudRuns' };
  };

  const publish = (): void => {
    set = build();
    for (const listener of [...listeners]) listener();
  };

  const stopTimer = (): void => {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  };

  const active = (): boolean => !disposed && listeners.size > 0 && deps.isVisible();

  const schedule = (): void => {
    stopTimer();
    if (!active()) return;
    timer = deps.setTimer(() => { timer = null; void poll(); }, running ? POLL_RUNNING_MS : POLL_IDLE_MS);
  };

  const apply = (result: ProjectFileChangesResult): void => {
    const next = new Map<string, { raw: string; row: ProjectFileChangeRow }>();
    for (const row of result.changes) {
      const path = graphPath(row.path);
      if (!path) continue;
      const held = next.get(path);
      if (!held || timeOf(row.createdAt) > timeOf(held.row.createdAt)) next.set(path, { raw: row.path, row });
    }
    const newest = [...next.values()].reduce((max, { row }) => Math.max(max, timeOf(row.createdAt)), 0);
    // The first poll is the baseline: what already existed is not a write happening now.
    if (newestSeen !== null && newest > newestSeen) writes += 1;
    newestSeen = Math.max(newestSeen ?? 0, newest);
    for (const path of [...counts.keys()]) {
      // A newer change to the file makes its learned counts stale.
      const was = rows.get(path)?.row.createdAt;
      if (!next.has(path) || (was && next.get(path)!.row.createdAt !== was)) counts.delete(path);
    }
    rows = next;
    running = result.running;
    publish();
  };

  async function poll(): Promise<void> {
    if (polling || !active()) return;
    polling = true;
    try {
      apply(await deps.fetchChanges(projectId));
    } catch (error) {
      // Keep the last set; say why it did not refresh.
      deps.report('cloud changes poll failed', error, { projectId });
    } finally {
      polling = false;
      schedule();
    }
  }

  const onVisibility = (): void => {
    if (!active()) { stopTimer(); return; }
    if (timer === null && !polling) void poll();
  };

  return {
    current: () => set,

    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        stopVisibility = deps.onVisibilityChange(onVisibility);
        if (active()) void poll();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stopTimer();
          stopVisibility?.();
          stopVisibility = null;
        }
      };
    },

    async readHunks(path): Promise<readonly WorkingChangeHunk[]> {
      const held = rows.get(path);
      if (!held) return [];
      try {
        const content = await deps.fetchContent(held.row.taskId, held.raw);
        if (!content.bound) return [];
        if (tooLargeToDiff(content.base, content.current)) {
          deps.report('file too large to diff in the browser', new Error(path), { projectId, path });
          return [];
        }
        const diff = diffToHunks(content.base, content.current);
        counts.set(path, { added: diff.added, removed: diff.removed });
        publish();
        return diff.hunks;
      } catch (error) {
        deps.report('cloud change hunks failed', error, { projectId, path });
        return [];
      }
    },

    open(path) {
      const held = rows.get(path);
      if (held) deps.openTab(ticketHref(held.row.taskId));
    },

    dispose() {
      disposed = true;
      listeners.clear();
      stopTimer();
      stopVisibility?.();
      stopVisibility = null;
    },
  };
}
