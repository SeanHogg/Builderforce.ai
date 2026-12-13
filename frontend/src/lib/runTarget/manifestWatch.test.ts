import { describe, expect, it, vi } from 'vitest';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { watchManifest } from './manifestWatch';
import { createManifestFollower } from '../../../../packages/agent-workforce/src/manifestFollower';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function fakeFs(text = '{"a":1}') {
  let emit: (change: { path: string; type: string; from?: string }) => void = () => undefined;
  const unwatch = vi.fn();
  return {
    fs: { watch: (listener: typeof emit) => ((emit = listener), unwatch), readText: vi.fn(async () => text) },
    emit: (path: string, type = 'write') => emit({ path, type }),
    emitChange: (change: { path: string; type: string; from?: string }) => emit(change),
    unwatch,
  };
}

describe('watchManifest', () => {
  it('hands on the re-read manifest when the manifest file is written', async () => {
    const f = fakeFs();
    const listener = vi.fn();
    watchManifest(f.fs, (text) => JSON.parse(text), listener, vi.fn());
    f.emit('/' + MANIFEST_READ_PATHS[0]);
    await tick();
    expect(listener).toHaveBeenCalledWith({ a: 1 });
  });

  it('ignores other files and removals', async () => {
    const f = fakeFs();
    const listener = vi.fn();
    watchManifest(f.fs, (text) => JSON.parse(text), listener, vi.fn());
    f.emit('/src/index.ts');
    f.emit('/' + MANIFEST_READ_PATHS[0], 'remove');
    await tick();
    expect(listener).not.toHaveBeenCalled();
  });

  it('regression: an unparseable manifest is reported, never thrown, and the listener is not called', async () => {
    const f = fakeFs('{not json');
    const listener = vi.fn();
    const onError = vi.fn();
    watchManifest(f.fs, (text) => JSON.parse(text), listener, onError);
    f.emit(MANIFEST_READ_PATHS[0]!);
    await tick();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('regression: a manifest the filesystem cannot read (undefined) is reported, never resolved or delivered', async () => {
    const f = fakeFs();
    f.fs.readText.mockResolvedValueOnce(undefined as unknown as string);
    const listener = vi.fn();
    const onError = vi.fn();
    const resolve = vi.fn((text: string) => JSON.parse(text));
    watchManifest(f.fs, resolve, listener, onError);
    f.emit(MANIFEST_READ_PATHS[0]!);
    await tick();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(resolve).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });

  it('regression: a create or a rename onto the manifest is read like a write', async () => {
    const f = fakeFs();
    const listener = vi.fn();
    watchManifest(f.fs, (text) => JSON.parse(text), listener, vi.fn());
    f.emit('/' + MANIFEST_READ_PATHS[0], 'create');
    f.emit('/' + MANIFEST_READ_PATHS[0], 'rename');
    await tick();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('regression: a rename counts only when its RESULTING path is the manifest: renaming another file, or the manifest away, reads nothing', async () => {
    const f = fakeFs();
    const listener = vi.fn();
    watchManifest(f.fs, (text) => JSON.parse(text), listener, vi.fn());
    f.emit('/src/other.json', 'rename');
    // The manifest renamed away: the event's path is where it went.
    f.emitChange({ path: '/old-manifest.bak', type: 'rename', from: '/' + MANIFEST_READ_PATHS[0] });
    await tick();
    expect(listener).not.toHaveBeenCalled();
    f.emitChange({ path: '/' + MANIFEST_READ_PATHS[0], type: 'rename', from: '/draft.json' });
    await tick();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('regression: a newer save that FAILS to read does not drop an older read still in flight', async () => {
    const f = fakeFs();
    const setBudget = vi.fn();
    // The real follower: which read supersedes which is ITS rule, and the watcher must honour it.
    const follower = createManifestFollower(vi.fn());
    follower.attach({ setBudget }, {});
    const slow: Array<() => void> = [];
    let calls = 0;
    const resolve = () => new Promise<unknown>((done, fail) => {
      const save = ++calls;
      slow.push(() => (save === 1
        ? done({ name: 'org', agents: { a: { role: 'writer' } }, capabilities: { workforce: { budget: { usdPerDay: 6 } } } })
        : fail(new Error('unparseable'))));
    });
    const onError = vi.fn();
    watchManifest(f.fs, resolve, follower, onError);
    f.emit('/' + MANIFEST_READ_PATHS[0]);
    f.emit('/' + MANIFEST_READ_PATHS[0]);
    await tick();
    slow[1]!(); // the newer save fails first
    slow[0]!(); // the older, valid read lands after it
    await tick();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(setBudget).toHaveBeenCalledTimes(1);
    expect(setBudget.mock.calls[0]![0]).toMatchObject({ usdPerDay: 6 });
  });

  it('regression: two quick saves whose reads resolve out of order deliver only the latest save', async () => {
    const f = fakeFs();
    const delivered: unknown[] = [];
    // The sink numbers each read when it begins; a read finishing after a newer one began is dropped.
    let latest = 0;
    const sink = { read: () => { const mine = ++latest; return (m: unknown) => { if (mine === latest) delivered.push(m); }; } };
    const slow: Array<() => void> = [];
    const resolve = () => new Promise<unknown>((done) => { const save = slow.length + 1; slow.push(() => done(`save-${save}`)); });
    watchManifest(f.fs, resolve, sink, vi.fn());
    f.emit('/' + MANIFEST_READ_PATHS[0]);
    f.emit('/' + MANIFEST_READ_PATHS[0]);
    await tick();
    expect(slow).toHaveLength(2);
    slow[1]!();
    slow[0]!();
    await tick();
    expect(delivered).toEqual(['save-2']);
  });

  it('returns the filesystem watch unsubscribe', () => {
    const f = fakeFs();
    watchManifest(f.fs, () => undefined, () => undefined, vi.fn())();
    expect(f.unwatch).toHaveBeenCalled();
  });
});
