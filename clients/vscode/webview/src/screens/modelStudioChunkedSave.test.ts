import { describe, expect, it, vi } from 'vitest';
import type { SaveTarget } from '@builderforce/model-studio';
import { createSaveTargetOpener, SAVE_CHUNK_BYTES, type BridgeRequest } from './modelStudioChunkedSave';

function fakeBridge(open: { sessionId?: string; saved?: boolean } = { sessionId: 's1' }) {
  const calls: Array<{ type: string; payload?: Record<string, unknown> }> = [];
  const request = vi.fn(async (type: string, payload?: Record<string, unknown>) => {
    calls.push({ type, payload });
    if (type === 'modelStudio.saveFileOpen') return open;
    if (type === 'modelStudio.saveFileClose') return { saved: payload?.abort !== true };
    return {};
  });
  return { calls, request: request as unknown as BridgeRequest };
}

const decode = (base64: unknown) => atob(String(base64));

describe('createSaveTargetOpener', () => {
  it('regression: opens the host save dialog immediately, before anything is written (M3)', () => {
    const { calls, request } = fakeBridge();
    void createSaveTargetOpener(request)('model.gguf', 99);
    expect(calls).toEqual([{ type: 'modelStudio.saveFileOpen', payload: { filename: 'model.gguf' } }]);
  });

  it('regression: writes batch into ~4 MiB chunk messages, and close commits the session', async () => {
    const { calls, request } = fakeBridge();
    const target = (await createSaveTargetOpener(request)('model.gguf')) as SaveTarget;
    await target.write(new Uint8Array(SAVE_CHUNK_BYTES).fill(65));
    await target.write(new Uint8Array([66, 67]));
    await target.close();

    const chunks = calls.filter((c) => c.type === 'modelStudio.saveFileChunk');
    expect(chunks).toHaveLength(2);
    expect(decode(chunks[0]!.payload!.base64).length).toBe(SAVE_CHUNK_BYTES);
    expect(decode(chunks[1]!.payload!.base64)).toBe('BC');
    expect(calls.at(-1)).toEqual({ type: 'modelStudio.saveFileClose', payload: { sessionId: 's1' } });
  });

  it('regression: abort (a digest mismatch) discards the host session and sends nothing pending', async () => {
    const { calls, request } = fakeBridge();
    const target = (await createSaveTargetOpener(request)('model.gguf')) as SaveTarget;
    await target.write(new Uint8Array([1, 2, 3]));
    await target.abort(new Error('artifact_digest_mismatch'));
    expect(calls.some((c) => c.type === 'modelStudio.saveFileChunk')).toBe(false);
    expect(calls.at(-1)).toEqual({ type: 'modelStudio.saveFileClose', payload: { sessionId: 's1', abort: true } });
  });

  it('a dismissed dialog answers cancelled', async () => {
    const { request } = fakeBridge({ saved: false });
    expect(await createSaveTargetOpener(request)('model.gguf')).toBe('cancelled');
  });
});
