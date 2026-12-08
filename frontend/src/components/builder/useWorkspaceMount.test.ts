// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { installOrRestore } = vi.hoisted(() => ({
  installOrRestore: vi.fn(async ({ install }: { install: () => Promise<number> }) => install()),
}));

vi.mock('@/lib/browserRuntime/installSnapshots', () => ({
  installOrRestore,
  installSnapshotKey: () => 'key',
}));
vi.mock('@/lib/browserRuntime/previewRuntime', () => ({ bootSharedPreviewRuntime: vi.fn() }));
vi.mock('@/lib/scaffoldRepair', () => ({
  // Identity repair: nothing restored, so the hook's own gathering is what is under test.
  repairScaffold: (contents: Record<string, string>) => ({ repaired: contents, restored: [] }),
}));

import { useWorkspaceMount } from './useWorkspaceMount';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import type { RunLog } from '@/lib/runLog';

const store = { id: 'local:mount-test', read: vi.fn(), write: vi.fn() } as unknown as WorkspaceFileStore;
const log = () => ({ ok: vi.fn(), warn: vi.fn(), error: vi.fn() }) as unknown as RunLog & Record<'ok' | 'warn' | 'error', ReturnType<typeof vi.fn>>;

function mounted(fileContents: Record<string, string>, runCommandAndWait = vi.fn(async () => 0)) {
  const hook = renderHook(() => useWorkspaceMount({
    store, modality: 'designer' as never, files: [], setFiles: vi.fn(), fileContents, setFileContents: vi.fn(), runCommandAndWait,
  }));
  return { ...hook, runCommandAndWait };
}

beforeEach(() => { vi.clearAllMocks(); });

describe('useWorkspaceMount', () => {
  it('returns the project contents as the mount', async () => {
    const { result } = mounted({ 'index.html': '<p>hi</p>' });
    expect(await result.current.assembleMountContents()).toEqual({ 'index.html': '<p>hi</p>' });
  });

  it('is null, and says so, when package.json is not valid JSON', async () => {
    const { result } = mounted({ 'package.json': '{ nope' });
    const l = log();
    expect(await result.current.assembleMountContents(l)).toBeNull();
    expect(l.error).toHaveBeenCalledWith('invalidPackageJson');
  });

  it('installs nothing when there is no package.json', async () => {
    const { result, runCommandAndWait } = mounted({});
    expect(await result.current.ensureInstalled({})).toBe(0);
    expect(runCommandAndWait).not.toHaveBeenCalled();
  });

  it('installs once and skips the reinstall while package.json is unchanged', async () => {
    const { result, runCommandAndWait } = mounted({});
    const mount = { 'package.json': '{"name":"a"}' };
    const l = log();

    expect(await result.current.ensureInstalled(mount, undefined, l)).toBe(0);
    expect(await result.current.ensureInstalled(mount, undefined, l)).toBe(0);

    expect(runCommandAndWait).toHaveBeenCalledTimes(1);
    expect(l.ok).toHaveBeenCalledWith('depsUnchanged');
  });

  it('a failed install is reported and retried next time', async () => {
    const runCommandAndWait = vi.fn(async () => 1);
    const { result } = mounted({}, runCommandAndWait);
    const mount = { 'package.json': '{"name":"a"}' };

    expect(await result.current.ensureInstalled(mount)).toBe(1);
    expect(await result.current.ensureInstalled(mount)).toBe(1);
    expect(runCommandAndWait).toHaveBeenCalledTimes(2);
  });
});
