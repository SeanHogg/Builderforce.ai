// @vitest-environment jsdom
/** A corpus file whose registration as a dataset is refused is kept, and the workspace terminal says why it is not in the picker. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string) => (caught: unknown) => { report(what, caught); } }));
const importCanvasDataset = vi.hoisted(() => vi.fn());
vi.mock('@/lib/modelStudio/webModelStudioClient', () => ({ importCanvasDataset }));
vi.mock('@/lib/workspaceFileEvents', () => ({ subscribeWorkspaceFiles: () => () => {} }));

import { ApiRequestError } from '@/lib/apiClient';
import type { RunLog } from '@/lib/runLog';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import { useWorkspaceFiles } from './useWorkspaceFiles';

const FILE = 'data/train.jsonl';
const CONTENT = JSON.stringify({ instruction: 'Greet', output: 'Hi', group: 7 });

async function created() {
  const store = { id: 3, list: vi.fn(async () => []), write: vi.fn(async () => undefined), remove: vi.fn() };
  const error = vi.fn();
  const { result } = renderHook(() => useWorkspaceFiles({
    store: store as unknown as WorkspaceFileStore,
    modality: 'designer' as never,
    setFiles: vi.fn(),
    fileContents: {},
    setFileContents: vi.fn(),
    previewUrl: undefined,
    writePreviewFile: vi.fn(async () => {}),
    refLog: { error } as unknown as RunLog,
    onOpenInEditor: vi.fn(),
  }));
  await act(async () => { expect(result.current.createProjectFile(FILE, CONTENT)).toEqual({ ok: true }); });
  return { store, error, result };
}

beforeEach(() => { report.mockReset(); importCanvasDataset.mockReset(); });

describe('useWorkspaceFiles: a corpus the server refuses', () => {
  it('regression: a malformed group is told as such; the file is kept and open', async () => {
    importCanvasDataset.mockRejectedValue(new ApiRequestError('examples.0: group must be a string', 400, 'invalid_group'));
    const { store, error, result } = await created();
    expect(error.mock.calls).toEqual([['datasetGroupInvalid', { path: FILE }]]);
    expect(store.write).toHaveBeenCalledWith(FILE, CONTENT);
    expect(store.remove).not.toHaveBeenCalled();
    expect(result.current.activeFile).toBe(FILE);
    expect(result.current.datasetsRegistered).toBe(0);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('regression: any other failure says the dataset was not registered', async () => {
    importCanvasDataset.mockRejectedValue(new Error('offline'));
    expect((await created()).error.mock.calls).toEqual([['datasetNotRegistered', { path: FILE }]]);
  });

  it('says nothing when the dataset is registered', async () => {
    importCanvasDataset.mockResolvedValue({ id: 'ds-1' });
    const { error, result } = await created();
    expect(error).not.toHaveBeenCalled();
    expect(result.current.datasetsRegistered).toBe(1);
  });

  it.each(['en', 'de', 'es', 'fr', 'zh'])('both messages are worded in %s', (locale) => {
    const messages = JSON.parse(readFileSync(path.resolve(process.cwd(), `src/i18n/messages/${locale}.json`), 'utf8')) as { ide: { runLog: Record<string, string> } };
    for (const key of ['datasetGroupInvalid', 'datasetNotRegistered']) expect(messages.ide.runLog[key]).toContain('{path}');
  });
});
