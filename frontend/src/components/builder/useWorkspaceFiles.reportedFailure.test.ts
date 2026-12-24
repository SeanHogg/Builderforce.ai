// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({
  recordedFailure: <T,>(what: string, fallback: T) => (caught: unknown) => {
    report(what, caught);
    return fallback;
  },
}));
vi.mock('@/lib/modelStudio/webModelStudioClient', () => ({ importCanvasDataset: vi.fn() }));
vi.mock('@/lib/workspaceFileEvents', () => ({ subscribeWorkspaceFiles: () => () => {} }));

import { useWorkspaceFiles } from './useWorkspaceFiles';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import type { RunLog } from '@/lib/runLog';

const SECRET_PATH = 'clients/acme-private/plan.md';

function hooked(store: Partial<WorkspaceFileStore>) {
  const refLog = { error: vi.fn(), warn: vi.fn(), ok: vi.fn() } as unknown as RunLog & { error: ReturnType<typeof vi.fn> };
  const setFileContents = vi.fn();
  const hook = renderHook(() => useWorkspaceFiles({
    store: { id: 'local:files-test', list: vi.fn(async () => []), ...store } as unknown as WorkspaceFileStore,
    modality: 'designer' as never,
    setFiles: vi.fn(),
    fileContents: {},
    setFileContents,
    previewUrl: undefined,
    writePreviewFile: vi.fn(async () => {}),
    refLog,
    onOpenInEditor: vi.fn(),
  }));
  return { ...hook, refLog, setFileContents };
}

beforeEach(() => { report.mockReset(); });

describe('useWorkspaceFiles: a failed file load is reported without the workspace path', () => {
  it('regression: reports the read failure, keeps the run-log line, and still opens the tab uncached', async () => {
    // The local store's own message names the path (`File not found: <path>`).
    const failure = new Error(`File not found: ${SECRET_PATH}`);
    const { result, refLog, setFileContents } = hooked({ read: vi.fn(async () => { throw failure; }) });

    await act(async () => { await result.current.openFile(SECRET_PATH); });

    expect(report).toHaveBeenCalledTimes(1);
    const [what, caught] = report.mock.calls[0]!;
    // The label and the reason both go to the product Quality ingest: neither may carry the user's path.
    expect(what).not.toContain(SECRET_PATH);
    expect(what).not.toContain('acme');
    expect(caught).toBeInstanceOf(Error);
    const reason = `${(caught as Error).name}: ${(caught as Error).message}`;
    expect(reason).not.toContain(SECRET_PATH);
    expect(reason).not.toContain('acme');
    expect((caught as Error).name).toBe(failure.name);
    // Behaviour kept: the run log names the file, nothing is cached, and the tab still opens.
    expect(refLog.error).toHaveBeenCalledWith('fileLoadFailed', { path: SECRET_PATH });
    expect(setFileContents).not.toHaveBeenCalled();
    expect(result.current.openFiles).toEqual([SECRET_PATH]);
    expect(result.current.activeFile).toBe(SECRET_PATH);
  });

  it('regression: a failed delete is reported with a fixed label and the file list is refreshed', async () => {
    const list = vi.fn(async () => []);
    const { result } = hooked({ list, remove: vi.fn(async () => { throw new Error(`File not found: ${SECRET_PATH}`); }) });

    await act(async () => { await result.current.removeFile(SECRET_PATH); });

    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![0]).not.toContain(SECRET_PATH);
    expect((report.mock.calls[0]![1] as Error).message).not.toContain(SECRET_PATH);
    expect(list).toHaveBeenCalled();
  });
});
