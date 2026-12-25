// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StudioError, type SaveTarget } from '@builderforce/model-studio';
import { openSaveTarget } from './saveTarget';

const reported = vi.hoisted(() => [] as Array<{ what: string; error: unknown }>);
vi.mock('@/lib/reportError', () => ({
  recordedFailure: (what: string, fallback: unknown) => (error: unknown) => {
    reported.push({ what, error });
    return fallback;
  },
}));

/** A writable that records what was written, and whether it was closed or aborted. */
function recordingWritable() {
  const written: string[] = [];
  const state = { closed: false, aborted: false };
  const decoder = new TextDecoder();
  const writable = new WritableStream<Uint8Array>({
    write(chunk) { written.push(decoder.decode(chunk)); },
    close() { state.closed = true; },
    abort() { state.aborted = true; },
  });
  return { writable, written, state };
}

type PickerWindow = { showSaveFilePicker?: unknown };

function installPicker(picker: unknown) {
  (window as unknown as PickerWindow).showSaveFilePicker = picker;
}

afterEach(() => {
  delete (window as unknown as PickerWindow).showSaveFilePicker;
  vi.restoreAllMocks();
});

// Moved from `download.stream.test.ts` with `openSaveTarget` (unchanged but for its module and its dropped size hint).
describe('openSaveTarget', () => {
  it('regression: calls the picker IMMEDIATELY — in the same tick, while the click activation is live', () => {
    const picker = vi.fn(() => new Promise(() => undefined));
    installPicker(picker);
    void openSaveTarget('model.gguf');
    expect(picker).toHaveBeenCalledWith({ suggestedName: 'model.gguf' });
  });

  it('regression: writes chunks into the picked file, which commits only on close (M3)', async () => {
    const sink = recordingWritable();
    installPicker(async () => ({ createWritable: async () => sink.writable }));
    const target = (await openSaveTarget('model.gguf')) as SaveTarget;
    await target.write(new TextEncoder().encode('model-'));
    await target.write(new TextEncoder().encode('bytes'));
    await target.close();
    expect(sink.written.join('')).toBe('model-bytes');
    expect(sink.state.closed).toBe(true);
  });

  it('regression: abort (a digest mismatch) discards the picked file — and removes the file the picker created', async () => {
    const sink = recordingWritable();
    const remove = vi.fn(async () => undefined);
    installPicker(async () => ({ createWritable: async () => sink.writable, remove }));
    const target = (await openSaveTarget('model.gguf')) as SaveTarget;
    await target.write(new TextEncoder().encode('part'));
    await target.abort(new Error('artifact_digest_mismatch'));
    expect(sink.state.aborted).toBe(true);
    expect(sink.state.closed).toBe(false);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('regression: a browser that cannot (or will not) remove the empty file reports it and tells the person it may remain', async () => {
    reported.length = 0;
    for (const remove of [undefined, async () => { throw new DOMException('locked', 'NoModificationAllowedError'); }]) {
      installPicker(async () => ({ createWritable: async () => recordingWritable().writable, ...(remove ? { remove } : {}) }));
      const target = (await openSaveTarget('model.gguf')) as SaveTarget;
      const error = await target.abort(new Error('artifact_digest_mismatch')).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(StudioError);
      expect(error).toMatchObject({ code: 'artifactPartialFileRemains', detail: 'model.gguf' });
    }
    expect(reported).toHaveLength(2);
    expect(reported.every((r) => r.what.includes('model.gguf'))).toBe(true);
  });

  it('answers cancelled when the person dismisses the picker', async () => {
    installPicker(async () => { throw new DOMException('cancelled', 'AbortError'); });
    expect(await openSaveTarget('model.gguf')).toBe('cancelled');
  });

  it('answers null where the browser cannot stream to disk (no picker, or it refused one)', async () => {
    expect(await openSaveTarget('model.gguf')).toBeNull();
    installPicker(async () => { throw new DOMException('no activation', 'SecurityError'); });
    expect(await openSaveTarget('model.gguf')).toBeNull();
  });
});

describe('openSaveTarget when the picked file cannot be opened for writing', () => {
  it('regression: the empty file the picker created is removed, and the opening failure surfaces', async () => {
    const refusal = new DOMException('denied', 'NotAllowedError');
    const remove = vi.fn(async () => undefined);
    installPicker(async () => ({ createWritable: async () => { throw refusal; }, remove }));
    await expect(openSaveTarget('model.gguf')).rejects.toBe(refusal);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('regression: a removal that fails then is reported, and the opening failure still surfaces', async () => {
    reported.length = 0;
    const refusal = new DOMException('denied', 'NotAllowedError');
    const locked = new DOMException('locked', 'NoModificationAllowedError');
    installPicker(async () => ({ createWritable: async () => { throw refusal; }, remove: async () => { throw locked; } }));
    await expect(openSaveTarget('model.gguf')).rejects.toBe(refusal);
    expect(reported).toEqual([{ what: expect.stringContaining('model.gguf'), error: locked }]);
  });
});
