import { describe, expect, it, vi } from 'vitest';
import type { SaveFolder } from '@builderforce/model-studio';
import { createSaveFolderOpener, type BridgeRequest } from './modelStudioChunkedSave';

function folderBridge(opened: { folderId?: string; cancelled?: boolean } = { folderId: 'f1' }) {
  const calls: Array<{ type: string; payload?: Record<string, unknown> }> = [];
  let sessions = 0;
  const request = vi.fn(async (type: string, payload?: Record<string, unknown>) => {
    calls.push({ type, payload });
    if (type === 'modelStudio.saveFolderOpen') return opened;
    if (type === 'modelStudio.saveFolderFile') return { sessionId: `s${(sessions += 1)}` };
    return {};
  });
  return { calls, request: request as unknown as BridgeRequest };
}

describe('createSaveFolderOpener', () => {
  it('regression: opens the host folder dialog immediately, before any file is opened', () => {
    const { calls, request } = folderBridge();
    void createSaveFolderOpener(request)();
    expect(calls).toEqual([{ type: 'modelStudio.saveFolderOpen', payload: undefined }]);
  });

  it('regression: each manifest file is a chunked session inside the chosen folder', async () => {
    const { calls, request } = folderBridge();
    const folder = (await createSaveFolderOpener(request)()) as SaveFolder;
    const target = await folder.openFile('shards/model-00001.gguf');
    expect(calls.at(-1)).toEqual({ type: 'modelStudio.saveFolderFile', payload: { folderId: 'f1', path: 'shards/model-00001.gguf' } });

    await target.write(new Uint8Array([65, 66]));
    await target.close();
    expect(calls.filter((c) => c.type === 'modelStudio.saveFileChunk').map((c) => c.payload!.sessionId)).toEqual(['s1']);
    expect(calls.at(-1)).toEqual({ type: 'modelStudio.saveFileClose', payload: { sessionId: 's1' } });
  });

  it('regression: discard asks the host to remove what this export created', async () => {
    const { calls, request } = folderBridge();
    const folder = (await createSaveFolderOpener(request)()) as SaveFolder;
    await folder.discard();
    expect(calls.at(-1)).toEqual({ type: 'modelStudio.saveFolderDiscard', payload: { folderId: 'f1' } });
  });

  it('regression: finish tells the host the folder export is complete', async () => {
    const { calls, request } = folderBridge();
    const folder = (await createSaveFolderOpener(request)()) as SaveFolder;
    await folder.finish();
    expect(calls.at(-1)).toEqual({ type: 'modelStudio.saveFolderClose', payload: { folderId: 'f1' } });
  });

  it('a dismissed folder dialog answers cancelled', async () => {
    const { request } = folderBridge({ cancelled: true });
    expect(await createSaveFolderOpener(request)()).toBe('cancelled');
  });

  it('a host refusal of an unsafe path rejects openFile', async () => {
    const { request } = folderBridge();
    vi.mocked(request as unknown as (...args: unknown[]) => Promise<unknown>).mockImplementation(async (type: unknown) => {
      if (type === 'modelStudio.saveFolderOpen') return { folderId: 'f1' };
      throw new Error('The file path ../x cannot be saved');
    });
    const folder = (await createSaveFolderOpener(request)()) as SaveFolder;
    await expect(folder.openFile('../x')).rejects.toThrow(/cannot be saved/);
  });
});
