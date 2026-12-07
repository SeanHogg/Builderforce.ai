import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VirtualFileSystem } from '@seanhogg/builderforce-webcontainers-core';

/** The lease and the recovery coordinator, faked at the package boundary; the file system is real. */
const fake = vi.hoisted(() => ({
  owner: true,
  leaseError: false,
  recoverFails: false,
  released: 0,
  checkpoints: 0,
  failNext: 0,
  keys: [] as string[],
  removed: [] as string[],
}));
vi.mock('@seanhogg/builderforce-webcontainers/recovery', () => ({
  claimRuntimeLease: async () => fake.leaseError ? Promise.reject(new Error('IndexedDB is unavailable or blocked.')) : ({
    state: fake.owner ? { kind: 'owner', fencingToken: 1 } : { kind: 'owned-elsewhere' },
    release: async () => { fake.released += 1; },
  }),
  createEnvironmentRecovery: () => ({
    recover: async () => [fake.recoverFails ? { id: 'vfs', status: 'failed', detail: 'damaged payload 0' } : { id: 'vfs', status: 'fresh' }],
    checkpoint: async () => {
      fake.checkpoints += 1;
      if (fake.failNext > 0) { fake.failNext -= 1; throw new Error('QuotaExceededError'); }
    },
  }),
  createVfsParticipant: () => ({}),
  requestPersistentStorage: async () => 'persisted',
}));
vi.mock('@/lib/browserRuntime/webcontainersPackage', () => ({
  loadWebcontainers: async () => ({
    createSnapshotStore: () => ({
      keys: async () => fake.keys,
      remove: async (key: string) => { fake.removed.push(key); },
    }),
  }),
}));
vi.mock('@/lib/reportError', () => ({ recordedFailure: () => () => undefined }));

import { discardPreviewState, openPreviewState } from './previewState';

const FILES = { 'src/app.ts': 'one' };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function open(onChange = vi.fn()) {
  const fs = new VirtualFileSystem();
  fs.writeFile('/src/app.ts', 'one');
  return openPreviewState('7', FILES, fs, { durability: 'durable' }, new AbortController().signal, { onChange }).then((state) => ({ state, fs, onChange }));
}

beforeEach(() => {
  Object.assign(fake, { owner: true, leaseError: false, recoverFails: false, released: 0, checkpoints: 0, failNext: 0, keys: [], removed: [] });
  vi.stubGlobal('navigator', { locks: {}, storage: { persisted: async () => false, persist: async () => true } });
  // The lib suite runs in Node: a page's document and window, as far as the lifecycle events go.
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('openPreviewState', () => {
  it('saves a change 100 ms later and reports it saved', async () => {
    vi.useFakeTimers();
    const { state, fs } = await open();
    fs.writeFile('/src/app.ts', 'two');
    expect(state.persistence().status).toBe('pending');
    await vi.advanceTimersByTimeAsync(100);
    expect(fake.checkpoints).toBe(1);
    expect(state.persistence()).toMatchObject({ durability: 'durable', status: 'saved', storage: 'persisted' });
    await state.close();
  });

  it('saves at once when the page is hidden, without waiting for the delay', async () => {
    vi.useFakeTimers();
    const { state, fs } = await open();
    fs.writeFile('/src/app.ts', 'two');
    (document as { visibilityState: string }).visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.checkpoints).toBe(1);
    await state.close();
  });

  it('reports a failed save and retries it without a new change', async () => {
    vi.useFakeTimers();
    fake.failNext = 1;
    const { state, fs, onChange } = await open();
    fs.writeFile('/src/app.ts', 'two');
    await vi.advanceTimersByTimeAsync(100);
    expect(state.persistence()).toMatchObject({ status: 'failed', detail: 'QuotaExceededError' });
    expect(onChange).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fake.checkpoints).toBe(2);
    expect(state.persistence().status).toBe('saved');
    expect(state.persistence().detail).toBeUndefined();
    await state.close();
  });

  it('runs without saving in a second tab instead of failing, and leaves the lease line', async () => {
    fake.owner = false;
    const { state, fs } = await open();
    expect(state.persistence().status).toBe('other-tab');
    expect(fake.released).toBe(1);
    fs.writeFile('/src/app.ts', 'two');
    await state.checkpoint();
    expect(fake.checkpoints).toBe(0);
  });

  it('runs without saving when the browser keeps nothing, instead of failing the preview', async () => {
    fake.leaseError = true;
    const { state, fs } = await open();
    expect(state.persistence()).toMatchObject({ status: 'unavailable', detail: expect.stringContaining('IndexedDB') });
    fs.writeFile('/src/app.ts', 'two');
    await state.checkpoint();
    expect(fake.checkpoints).toBe(0);
  });

  it('runs on the workspace without saving over a checkpoint it cannot read', async () => {
    fake.recoverFails = true;
    const { state, fs } = await open();
    expect(state.persistence()).toMatchObject({ status: 'unavailable', detail: 'damaged payload 0' });
    expect(fake.released).toBe(1);
    expect(fs.readFile('/src/app.ts')).toBe('one');
    await state.checkpoint();
    expect(fake.checkpoints).toBe(0);
  });

  it('drops checkpoints of other source revisions', async () => {
    fake.keys = ['project:7:source:old:tmp:ephemeral'];
    const { state } = await open();
    await settle();
    expect(fake.removed).toEqual(['project:7:source:old:tmp:ephemeral']);
    await state.close();
    expect(fake.released).toBe(1);
  });
});

describe('discardPreviewState', () => {
  it('removes everything an earlier durable run saved', async () => {
    fake.keys = ['a', 'b'];
    await discardPreviewState('7');
    expect(fake.removed).toEqual(['a', 'b']);
  });
});
