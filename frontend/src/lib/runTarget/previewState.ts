import { VfsSnapshots, VirtualFileSystem } from '@seanhogg/builderforce-webcontainers-core';
import { claimRuntimeLease, createEnvironmentRecovery, createVfsParticipant, requestPersistentStorage } from '@seanhogg/builderforce-webcontainers/recovery';
import type { ApplicationSpec } from '@seanhogg/builderforce-webcontainers/app';
import type { StatePolicy } from '@seanhogg/builderforce-webcontainers-core/manifest';
import { loadWebcontainers } from '@/lib/browserRuntime/webcontainersPackage';
import { recordedFailure } from '@/lib/reportError';
import type { RunPersistence } from './runTarget';

/** What the browser run reads of `capabilities.state` (resolved by core's `resolveStatePolicy`; opt-out, default durable). */
export type PreviewStatePolicy = Pick<StatePolicy, 'durability' | 'source' | 'tempFiles'>;

/**
 * The workspace overlay of a browser run: what the running app changed in the
 * project's source files (writes and deletions), plus its scratch folder when
 * `tempFiles: "durable"`. On by default (`capabilities.state`, opt-out).
 *
 * Saved as the files change, never on close: a closing page cannot wait for
 * IndexedDB, so a save started at `pagehide` may never land. Each change is
 * saved 100 ms later, and at once when the page is hidden (tab switched,
 * minimised, closed), which a browser still gives time to finish. A failed save
 * is retried with backoff and reported (`RunPersistence.status: "failed"`), never
 * dropped. Restored after the workspace is mounted and before any process starts.
 *
 * One tab saves a project's state: the holder of its runtime lease. A second tab
 * runs the app without saving (`other-tab`) rather than failing to start, and
 * never takes over, so it cannot overwrite the first tab's work with its own.
 * Likewise a browser that keeps nothing (a private window, site data blocked) or
 * a checkpoint that cannot be read runs the app without saving (`unavailable`):
 * state is on by default, so it must never be the reason a preview fails.
 */

/** Checkpoint only changed workspace sources and explicitly durable scratch files.
 * Secrets issued by the host, installed dependencies, process memory and database
 * bytes have their own owners. Never archive the running filesystem wholesale. */
const excluded = /(^|\/)(?:node_modules|\.git|\.env(?:\.[^/]*)?|\.npmrc|\.ssh|\.aws|\.secrets?|secrets|[^/]+\.(?:pem|pfx|p12|key))(?:\/|$)/i;

const scratchDirectory = '.builderforce-runtime-tmp';

/** A change is saved this long after it, so a burst of writes is one save. */
const SAVE_DELAY_MS = 100;
/** A failed save is retried after 1 s, doubling to at most 30 s, until one succeeds. */
const RETRY_FIRST_MS = 1_000;
const RETRY_MAX_MS = 30_000;

const storeName = (projectId: string) => 'builderforce-preview-state-' + projectId;

/** Absolute /tmp belongs to each process. Durable scratch belongs in that
 * service's writable project mount, advertised through the conventional TMPDIR. */
export function prepareDurableScratch(spec: ApplicationSpec, root: string, fs: VirtualFileSystem): ApplicationSpec {
  return { ...spec, services: spec.services.map(service => {
    if (service.type !== 'application') return service;
    const mount = [service.root, scratchDirectory].filter(Boolean).join('/').replace(/^\.?\/+/, '');
    fs.mkdir('/' + mount);
    const path = root.replace(/\/+$/, '') + '/' + mount;
    return { ...service, env: { ...service.env, TMPDIR: path, TEMP: path, TMP: path } };
  }) };
}

/** An environment that opted out keeps nothing: drop what an earlier, durable run of the project saved. */
export async function discardPreviewState(projectId: string): Promise<void> {
  const wc = await loadWebcontainers();
  const store = wc.createSnapshotStore({ name: storeName(projectId) });
  await Promise.all((await store.keys()).map((key) => store.remove(key)));
}

export interface PreviewStateOptions {
  /** Called whenever `persistence()` changes. */
  onChange?(): void;
}

export interface PreviewState {
  /** Save now: what changed since the last save. Rejects when the save failed (it is retried anyway). */
  checkpoint(): Promise<void>;
  /** Save what is pending, stop watching and give up the lease. */
  close(): Promise<void>;
  persistence(): RunPersistence;
}

export async function openPreviewState(projectId: string, files: Record<string, string>, fs: VirtualFileSystem,
  policy: PreviewStatePolicy, signal: AbortSignal, options: PreviewStateOptions = {}): Promise<PreviewState> {
  const sources = new Set(Object.keys(files).map(path => '/' + path.replace(/^\/+/, '')).filter(path => !excluded.test(path) && !path.startsWith('/tmp/')));
  // A workspace edit made outside the guest is authoritative. A different source
  // revision can never be overwritten by a stale execution overlay.
  const revision = JSON.stringify([...sources].sort().map(path => [path, files[path.slice(1)] ?? files[path]]));
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(revision));
  const digest = [...new Uint8Array(bytes)].map(n => n.toString(16).padStart(2, '0')).join('');
  const wc = await loadWebcontainers();
  const storage = requestPersistentStorage();

  let persistence: RunPersistence = { durability: 'durable', status: 'saved', storage: 'unknown' };
  const update = (next: Partial<RunPersistence>) => {
    const merged = { ...persistence, ...next };
    if (!('detail' in next)) delete merged.detail;
    if (merged.status === persistence.status && merged.storage === persistence.storage && merged.detail === persistence.detail) return;
    persistence = merged;
    options.onChange?.();
  };
  void storage.then((granted) => update({ storage: granted }));
  const unsaved = (status: RunPersistence['status'], detail?: string): PreviewState => {
    update(detail === undefined ? { status } : { status, detail });
    return { checkpoint: async () => undefined, close: async () => undefined, persistence: () => persistence };
  };

  let lease: Awaited<ReturnType<typeof claimRuntimeLease>>;
  try {
    lease = await claimRuntimeLease(navigator.locks, 'builderforce:preview-state:' + projectId);
  } catch (error) {
    // No Web Locks, or IndexedDB unavailable or blocked: nothing can be kept in this browser.
    signal.throwIfAborted();
    return unsaved('unavailable', error instanceof Error ? error.message : String(error));
  }

  // Another tab saves this project's state. Run without saving, and leave the line
  // for its lease: taking over later would overwrite that tab's saved work with ours.
  if (lease.state.kind !== 'owner') {
    await lease.release();
    return unsaved('other-tab');
  }

  const shadow = new VirtualFileSystem();
  const journal = new VfsSnapshots(shadow, policy.source === 'snapshot' ? { maxDeltaOps: 0 } : undefined);
  const store = wc.createSnapshotStore({ name: storeName(projectId) });
  const key = 'project:' + projectId + ':source:' + digest + ':tmp:' + (policy.tempFiles ?? 'ephemeral');
  const recovery = createEnvironmentRecovery({ durability: 'durable', lease, participants: [
    createVfsParticipant({ key, fs: shadow, snapshots: journal, store }),
  ] });
  const eligible = (path: string) => sources.has(path) || (policy.tempFiles === 'durable' && path.split('/').includes(scratchDirectory) && !excluded.test(path));
  try {
    signal.throwIfAborted();
    const [result] = await recovery.recover();
    signal.throwIfAborted();
    if (result?.status === 'failed') throw new Error(result.detail);
    for (const marker of shadow.list()) {
      const remove = marker.startsWith('/removed/');
      const path = marker.slice(remove ? '/removed'.length : '/files'.length);
      if (!eligible(path)) continue;
      if (remove) { if (fs.isFile(path)) fs.rm(path); }
      else if (marker.startsWith('/files/')) fs.writeFile(path, shadow.readFile(marker)!);
    }
  } catch (error) {
    journal.dispose();
    await lease.release();
    if (signal.aborted) throw error;
    // An unreadable checkpoint is reported, and left as it is: the app runs on the workspace without saving over it.
    return unsaved('unavailable', error instanceof Error ? error.message : String(error));
  }
  // Checkpoints of other source revisions can never be restored again (the key names the revision): drop them.
  void store.keys()
    .then((keys) => Promise.all(keys.filter((other) => other !== key).map((other) => store.remove(other))))
    .catch(recordedFailure('Pruning stale preview checkpoints', undefined));

  let pending: Promise<void> = Promise.resolve();
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let retryDelay = RETRY_FIRST_MS;
  let closing: Promise<void> | undefined;
  function checkpoint(): Promise<void> {
    clearTimeout(timer);
    clearTimeout(retry);
    if (!dirty) return pending;
    dirty = false;
    update({ status: 'pending' });
    pending = pending.catch(recordedFailure('An earlier preview checkpoint failed; saving again', undefined)).then(() => recovery.checkpoint()).then(() => {
      retryDelay = RETRY_FIRST_MS;
      update({ status: dirty ? 'pending' : 'saved' });
    }, (error: unknown) => {
      dirty = true;
      update({ status: 'failed', detail: error instanceof Error ? error.message : String(error) });
      // Retry until a save succeeds, so a full disk or a blocked store recovers without a new change.
      if (!closing) {
        retry = setTimeout(() => { void checkpoint().catch(recordedFailure('Retrying a failed preview checkpoint', undefined)); }, retryDelay);
        retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS);
      }
      throw error;
    });
    return pending;
  }
  const unwatch = fs.watch(change => {
    const path = change.path;
    if (!eligible(path) || change.type === 'mkdir') return;
    const write = change.type === 'write';
    const opposite = (write ? '/removed' : '/files') + path;
    if (shadow.isFile(opposite)) shadow.rm(opposite);
    shadow.writeFile((write ? '/files' : '/removed') + path, write ? fs.readFile(path)! : '');
    dirty = true;
    update({ status: 'pending' });
    clearTimeout(timer);
    timer = setTimeout(() => { void checkpoint().catch(recordedFailure('Checkpointing preview state', undefined)); }, SAVE_DELAY_MS);
  });
  // Save at once when the page is hidden: the last moment a browser reliably lets a save finish.
  const flush = () => { void checkpoint().catch(recordedFailure('Checkpointing preview state on hide', undefined)); };
  const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
  const hasDocument = typeof document !== 'undefined';
  if (hasDocument) document.addEventListener('visibilitychange', onVisibility);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', flush);
  return {
    checkpoint() { return closing ?? checkpoint(); },
    close() {
      unwatch();
      if (hasDocument) document.removeEventListener('visibilitychange', onVisibility);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', flush);
      return closing ??= checkpoint().finally(async () => {
        clearTimeout(retry);
        journal.dispose();
        await lease.release();
      });
    },
    persistence: () => persistence,
  };
}
