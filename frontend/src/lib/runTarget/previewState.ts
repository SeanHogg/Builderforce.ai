import { VfsSnapshots, VirtualFileSystem } from '@seanhogg/builderforce-webcontainers-core';
import { claimRuntimeLease, createEnvironmentRecovery, createVfsParticipant } from '@seanhogg/builderforce-webcontainers/recovery';
import type { ApplicationSpec } from '@seanhogg/builderforce-webcontainers/app';
import { loadWebcontainers } from '@/lib/browserRuntime/webcontainersPackage';
import { recordedFailure } from '@/lib/reportError';

// The deployed core validates capabilities.state but does not export its policy type.
export interface PreviewStatePolicy {
  source?: 'snapshot' | 'journal';
  tempFiles?: 'ephemeral' | 'durable';
}

/** Checkpoint only changed workspace sources and explicitly durable scratch files.
 * Secrets issued by the host, installed dependencies, process memory and database
 * bytes have their own owners. Never archive the running filesystem wholesale. */
const excluded = /(^|\/)(?:node_modules|\.git|\.env(?:\.[^/]*)?|\.npmrc|\.ssh|\.aws|\.secrets?|secrets|[^/]+\.(?:pem|pfx|p12|key))(?:\/|$)/i;

const scratchDirectory = '.builderforce-runtime-tmp';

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

export async function openPreviewState(projectId: string, files: Record<string, string>, fs: VirtualFileSystem,
  policy: PreviewStatePolicy, signal: AbortSignal) {
  const sources = new Set(Object.keys(files).map(path => '/' + path.replace(/^\/+/, '')).filter(path => !excluded.test(path) && !path.startsWith('/tmp/')));
  // A workspace edit made outside the guest is authoritative. A different source
  // revision can never be overwritten by a stale execution overlay.
  const revision = JSON.stringify([...sources].sort().map(path => [path, files[path.slice(1)] ?? files[path]]));
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(revision));
  const digest = [...new Uint8Array(bytes)].map(n => n.toString(16).padStart(2, '0')).join('');
  const wc = await loadWebcontainers();
  const lease = await claimRuntimeLease(navigator.locks, 'builderforce:preview-state:' + projectId);
  const shadow = new VirtualFileSystem();
  const journal = new VfsSnapshots(shadow, policy.source === 'snapshot' ? { maxDeltaOps: 0 } : undefined);
  const store = wc.createSnapshotStore({ name: 'builderforce-preview-state-' + projectId });
  const key = 'project:' + projectId + ':source:' + digest + ':tmp:' + (policy.tempFiles ?? 'ephemeral');
  const recovery = createEnvironmentRecovery({ durability: 'local', lease, participants: [
    createVfsParticipant({ key, fs: shadow, snapshots: journal, store }),
  ] });
  const eligible = (path: string) => sources.has(path) || (policy.tempFiles === 'durable' && path.split('/').includes(scratchDirectory) && !excluded.test(path));
  try {
    signal.throwIfAborted();
    if (lease.state.kind !== 'owner') throw new Error('Another tab owns this workspace checkpoint');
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
    throw error;
  }

  let pending: Promise<void> = Promise.resolve();
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closing: Promise<void> | undefined;
  function checkpoint(): Promise<void> {
    clearTimeout(timer);
    if (!dirty) return pending;
    dirty = false;
    pending = pending.catch(recordedFailure('Retrying a failed preview checkpoint', undefined)).then(() => recovery.checkpoint()).catch(error => {
      dirty = true;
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
    clearTimeout(timer);
    timer = setTimeout(() => { void checkpoint().catch(recordedFailure('Checkpointing preview state', undefined)); }, 100);
  });
  return {
    checkpoint() { return closing ?? checkpoint(); },
    close() {
      unwatch();
      return closing ??= checkpoint().finally(async () => {
        journal.dispose();
        await lease.release();
      });
    },
  };
}
