import { describe, expect, it, vi } from 'vitest';
import type { ArtifactFile } from '@builderforce/model-artifact';
import { saveVerifiedArtifact } from '../../client';
import type { SaveTarget, StudioFiles } from '../../host/ModelStudioHost';
import { StudioError } from '../../studioError';
import { BLOB_SAVE_MAX_BYTES, openArtifactExport, saveArtifactFile } from './saveArtifactFile';

/** How a save fails: the body nothing reads is released, the real failure surfaces, and the person is told the right thing. */

/** sha256('gguf-bytes'). */
const SHA = '8cf68e2e6501e736f025f7752b48c55defa945419d2d10a87381e53ecd30f047';

const entry = (bytes: number, path = 'model/weights.gguf'): ArtifactFile => ({ path, sha256: SHA, bytes, digestAlg: 'sha256' }) as ArtifactFile;

const filesWith = (over: Partial<StudioFiles>): StudioFiles => ({ saveBlob: vi.fn(), filenameFromResponse: vi.fn(), ...over }) as unknown as StudioFiles;

/** A response whose body records whether it was cancelled. */
function cancellableResponse(text = 'gguf-bytes') {
  const cancel = vi.fn(async () => undefined);
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new TextEncoder().encode(text)); },
    cancel,
  });
  return { res: new Response(body), cancel };
}

const quietWarn = () => vi.spyOn(console, 'warn').mockImplementation(() => undefined);

describe('saveArtifactFile failures', () => {
  it('regression: a large file refused for the Blob path cancels its response body before the refusal', async () => {
    const { res, cancel } = cancellableResponse();
    const error = await saveArtifactFile(res, entry(BLOB_SAVE_MAX_BYTES + 1), filesWith({}), null).catch((e: unknown) => e);
    expect((error as StudioError).code).toBe('artifactTooLargeForBrowser');
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('regression: a digest mismatch is artifactDigestMismatch naming the file — never an HTTP download failure', async () => {
    const error = await saveArtifactFile(new Response('tampered!!'), entry(10), filesWith({}), null).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StudioError);
    expect(error).toMatchObject({ code: 'artifactDigestMismatch', detail: 'weights.gguf' });
    // The machine-readable message (a span's error) still carries the digest code.
    expect((error as Error).message).toContain('artifact_digest_mismatch');
  });

  it('regression: an abort that fails after a digest mismatch is reported, and the mismatch is the error shown', async () => {
    const warn = quietWarn();
    try {
      const target: SaveTarget = {
        write: vi.fn(async () => undefined),
        close: vi.fn(async () => undefined),
        abort: vi.fn(async () => { throw new StudioError('artifactPartialFileRemains', 'weights.gguf'); }),
      };
      const error = await saveArtifactFile(new Response('tampered!!'), entry(10), filesWith({}), target).catch((e: unknown) => e);
      expect(error).toMatchObject({ code: 'artifactDigestMismatch' });
      expect(target.abort).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe('saveVerifiedArtifact', () => {
  it('regression: a file with no digest to verify against cancels its body before the refusal', async () => {
    const { res, cancel } = cancellableResponse();
    const save = vi.fn();
    const noDigest = { path: 'model/weights.gguf', bytes: 10 } as ArtifactFile;
    await expect(saveVerifiedArtifact(res, noDigest, save)).rejects.toThrow('artifact_digest_missing');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('openArtifactExport failures', () => {
  it('regression: a refused second picker surfaces artifactTooLargeForBrowser even when aborting the first picker fails', async () => {
    const warn = quietWarn();
    try {
      const first: SaveTarget = { write: vi.fn(), close: vi.fn(), abort: vi.fn(async () => { throw new Error('remove refused'); }) };
      const openSaveTarget = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(null);
      const error = await openArtifactExport([entry(BLOB_SAVE_MAX_BYTES + 1, 'a.gguf'), entry(BLOB_SAVE_MAX_BYTES + 1, 'b.gguf')], filesWith({ openSaveTarget }))
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ code: 'artifactTooLargeForBrowser', detail: 'b.gguf' });
      expect(first.abort).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('regression: a target whose close is in flight is never aborted — an abort cannot land during a commit', async () => {
    let finishClose: () => void = () => undefined;
    const inner: SaveTarget = {
      write: vi.fn(async () => undefined),
      close: vi.fn(() => new Promise<void>((resolve) => { finishClose = resolve; })),
      abort: vi.fn(async () => undefined),
    };
    const destination = await openArtifactExport([entry(BLOB_SAVE_MAX_BYTES + 1)], filesWith({ openSaveTarget: vi.fn(async () => inner) }));
    const target = (await destination.targetOf(0)) as SaveTarget;
    const closing = target.close();
    await destination.abort(new Error('the export failed elsewhere'));
    expect(inner.abort).not.toHaveBeenCalled();
    finishClose();
    await closing;
    await destination.abort(new Error('again'));
    expect(inner.abort).not.toHaveBeenCalled();
  });
});

describe('the real Blob threshold', () => {
  it('is 64 MiB', () => {
    expect(BLOB_SAVE_MAX_BYTES).toBe(64 * 1024 * 1024);
  });

  it('regression: with the DEFAULT threshold, two files just over 64 MiB take the folder path — and nothing is fetched', async () => {
    const openSaveFolder = vi.fn(async () => 'cancelled' as const);
    const openSaveTarget = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      await openArtifactExport([entry(BLOB_SAVE_MAX_BYTES + 1, 'a.gguf'), entry(BLOB_SAVE_MAX_BYTES + 1, 'b.gguf')], filesWith({ openSaveFolder, openSaveTarget }));
      expect(openSaveFolder).toHaveBeenCalledTimes(1);
      expect(openSaveTarget).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('two files of exactly 64 MiB are small: no picker at all, each saved as a Blob', async () => {
    const openSaveFolder = vi.fn();
    const openSaveTarget = vi.fn();
    const destination = await openArtifactExport([entry(BLOB_SAVE_MAX_BYTES, 'a.gguf'), entry(BLOB_SAVE_MAX_BYTES, 'b.gguf')], filesWith({ openSaveFolder, openSaveTarget }));
    expect(openSaveFolder).not.toHaveBeenCalled();
    expect(openSaveTarget).not.toHaveBeenCalled();
    expect(await destination.targetOf(0)).toBeNull();
  });
});
