import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

/** The boot double: a plain swappable function, so a rejection is only ever created on call. */
let boot: () => Promise<unknown> = async () => undefined;
vi.mock('@/lib/browserRuntime/previewRuntime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/browserRuntime/previewRuntime')>()),
  bootSharedPreviewRuntime: () => boot(),
}));
const bootsTo = (...runtimes: unknown[]) => {
  boot = async () => runtimes.length > 1 ? runtimes.shift() : runtimes[0];
};

import { RuntimeInUse } from '@/lib/browserRuntime/runtimeErrors';
import { useInstantPreview } from './useInstantPreview';

/** A runtime double with just the surface the hook touches. Paths are absolute, as the VFS lists them. */
function fakeRuntime(profile: { supported: boolean; reason?: string }) {
  const files = new Map<string, string>();
  return {
    files,
    url: 'https://preview.builderforce.ai/__bfwc/abc/',
    fs: {
      list: () => [...files.keys()],
      rm: vi.fn((path: string) => files.delete(path)),
      writeFile: vi.fn((path: string, contents: string) => files.set(path, contents)),
    },
    writeTree: vi.fn((flat: Record<string, string>) => { for (const [p, c] of Object.entries(flat)) files.set(`/${p}`, c); }),
    profile: () => profile,
  };
}

describe('useInstantPreview', () => {

  it('serves a supported project and takes over live edits', async () => {
    const runtime = fakeRuntime({ supported: true });
    bootsTo(runtime);
    const { result } = renderHook(() => useInstantPreview());

    expect(await result.current.start({ 'index.html': '<div></div>' })).toEqual({ kind: 'ready', url: runtime.url });
    expect(result.current.write('src/App.tsx', 'x')).toBe(true);
    expect(runtime.fs.writeFile).toHaveBeenCalledWith('src/App.tsx', 'x');
  });

  it('clears the previous run before mounting, so deleted files do not linger', async () => {
    const runtime = fakeRuntime({ supported: true });
    runtime.files.set('/old.ts', 'stale');
    bootsTo(runtime);
    const { result } = renderHook(() => useInstantPreview());

    await result.current.start({ 'index.html': '' });
    expect([...runtime.files.keys()]).toEqual(['/index.html']);
  });

  it('keeps installed packages across runs, so an unchanged package.json does not reinstall', async () => {
    const runtime = fakeRuntime({ supported: true });
    bootsTo(runtime);
    const { result } = renderHook(() => useInstantPreview());

    await result.current.start({ 'index.html': '' });
    runtime.files.set('/node_modules/react/index.js', 'module.exports = {}');
    await result.current.start({ 'index.html': '' });
    expect([...runtime.files.keys()].sort()).toEqual(['/index.html', '/node_modules/react/index.js']);
  });

  it('declines an unsupported project with the runtime reason, taking no edits', async () => {
    bootsTo(fakeRuntime({ supported: false, reason: 'Next.js needs a Node server.' }));
    const { result } = renderHook(() => useInstantPreview());

    expect(await result.current.start({})).toEqual({ kind: 'declined', reason: 'Next.js needs a Node server.' });
    expect(result.current.write('a.ts', 'x')).toBe(false);
  });

  it('declines, rather than throws, when the runtime cannot boot', async () => {
    boot = async () => { throw new Error('The preview relay did not start.'); };
    const { result } = renderHook(() => useInstantPreview());

    expect(await result.current.start({})).toEqual({ kind: 'declined', reason: 'The preview relay did not start.' });
  });

  it('regression: a stale chunk at boot is thrown to the run (chunk recovery), not declined into a second attempt', async () => {
    boot = async () => { throw new Error('Loading chunk 70246 failed.'); };
    const { result } = renderHook(() => useInstantPreview());

    await expect(result.current.start({})).rejects.toThrow('Loading chunk 70246 failed.');
  });

  it('regression: a runtime an agent works in is thrown to the run, which words it, not declined into a second attempt', async () => {
    boot = async () => { throw new RuntimeInUse(); };
    const { result } = renderHook(() => useInstantPreview());

    await expect(result.current.start({})).rejects.toBeInstanceOf(RuntimeInUse);
  });

  it('stops taking edits once a later run falls back', async () => {
    bootsTo(fakeRuntime({ supported: true }), fakeRuntime({ supported: false, reason: 'no' }));
    const { result } = renderHook(() => useInstantPreview());
    await result.current.start({});
    await result.current.start({});
    expect(result.current.write('a.ts', 'x')).toBe(false);
  });
});
