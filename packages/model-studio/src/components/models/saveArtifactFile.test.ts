import { describe, expect, it, vi } from 'vitest';
import type { ArtifactFile } from '@builderforce/model-artifact';
import type { SaveFolder, SaveTarget, StudioFiles } from '../../host/ModelStudioHost';
import { StudioError } from '../../studioError';
import { BLOB_SAVE_MAX_BYTES, openArtifactExport, saveArtifactFile, savedFileName } from './saveArtifactFile';

/** sha256('gguf-bytes'). */
const SHA = '8cf68e2e6501e736f025f7752b48c55defa945419d2d10a87381e53ecd30f047';

function entry(bytes: number, path = 'model/weights.gguf'): ArtifactFile {
  return { path, sha256: SHA, bytes, digestAlg: 'sha256' } as ArtifactFile;
}

/** A target that records what it was given and how it ended. */
function recordingTarget() {
  const decoder = new TextDecoder();
  const state = { written: '', closed: false, aborted: false };
  const target: SaveTarget = {
    write: vi.fn(async (chunk: Uint8Array) => { state.written += decoder.decode(chunk); }),
    close: vi.fn(async () => { state.closed = true; }),
    abort: vi.fn(async () => { state.aborted = true; }),
  };
  return { target, state };
}

function filesWith(over: Partial<StudioFiles>): StudioFiles {
  return { saveBlob: vi.fn(), filenameFromResponse: vi.fn(), ...over } as unknown as StudioFiles;
}

const LARGE = BLOB_SAVE_MAX_BYTES + 1;

/** A folder that records the paths it created and whether it was discarded. */
function recordingFolder() {
  const opened: string[] = [];
  const state = { discarded: false };
  const folder: SaveFolder = {
    openFile: vi.fn(async (path: string) => { opened.push(path); return recordingTarget().target; }),
    discard: vi.fn(async () => { state.discarded = true; }),
    finish: vi.fn(async () => undefined),
  };
  return { folder, opened, state };
}

describe('openArtifactExport', () => {
  it('names the saved file after the last path segment', () => {
    expect(savedFileName({ path: 'a/b/model.gguf' })).toBe('model.gguf');
    expect(savedFileName({ path: 'model.gguf' })).toBe('model.gguf');
  });

  it('regression: opens a single large file\'s picker SYNCHRONOUSLY — before the first await — so it keeps the click activation', () => {
    const openSaveTarget = vi.fn(() => new Promise<never>(() => undefined));
    const openSaveFolder = vi.fn();
    void openArtifactExport([entry(LARGE)], filesWith({ openSaveTarget, openSaveFolder }));
    // Not awaited: the call already happened in the same tick as the click. One large file keeps the file picker.
    expect(openSaveTarget).toHaveBeenCalledWith('weights.gguf', LARGE);
    expect(openSaveFolder).not.toHaveBeenCalled();
  });

  it('regression: several large files open ONE folder picker, synchronously, and every file (small ones too) goes into it', async () => {
    const { folder, opened } = recordingFolder();
    const openSaveFolder = vi.fn(async () => folder);
    const openSaveTarget = vi.fn();
    const manifest = [entry(LARGE, 'shard-1.gguf'), entry(LARGE, 'shard-2.gguf'), entry(10, 'tokenizer.json')];
    const pending = openArtifactExport(manifest, filesWith({ openSaveFolder, openSaveTarget }));
    expect(openSaveFolder).toHaveBeenCalledTimes(1);
    const destination = await pending;
    for (const index of [0, 1, 2]) expect(await destination.targetOf(index)).not.toBeNull();
    expect(opened).toEqual(['shard-1.gguf', 'shard-2.gguf', 'tokenizer.json']);
    expect(openSaveTarget).not.toHaveBeenCalled();
  });

  it('regression: a failed folder export discards the folder\'s files', async () => {
    const { folder, state } = recordingFolder();
    const destination = await openArtifactExport([entry(LARGE, 'a'), entry(LARGE, 'b')], filesWith({ openSaveFolder: async () => folder }));
    await destination.abort(new Error('boom'));
    expect(state.discarded).toBe(true);
  });

  it('regression: with no folder picker, it falls back to a file picker per large file', async () => {
    const openSaveTarget = vi.fn(async (_name: string) => recordingTarget().target);
    const destination = await openArtifactExport([entry(LARGE, 'a.gguf'), entry(LARGE, 'b.gguf')], filesWith({ openSaveFolder: async () => null, openSaveTarget }));
    expect(openSaveTarget.mock.calls.map((call) => call[0])).toEqual(['a.gguf', 'b.gguf']);
    expect(await destination.targetOf(1)).not.toBeNull();
  });

  it('a dismissed folder picker skips every file', async () => {
    const destination = await openArtifactExport([entry(LARGE), entry(LARGE)], filesWith({ openSaveFolder: async () => 'cancelled' }));
    expect(await destination.targetOf(0)).toBe('cancelled');
  });

  it.each([
    ['names that differ in case only', ['model.gguf', 'README.md', 'readme.md'], 'README.md, readme.md'],
    ['a file that is another file\'s folder', ['a.json', 'model.gguf', 'a.json/config.json'], 'a.json, a.json/config.json'],
  ])('regression: a folder export refuses %s before any file is opened, and gives the folder back', async (_what, paths, detail) => {
    const { folder } = recordingFolder();
    const error = await openArtifactExport(paths.map((path) => entry(LARGE, path)), filesWith({ openSaveFolder: async () => folder })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StudioError);
    expect(error).toMatchObject({ code: 'artifactPathsConflict', detail });
    expect(folder.openFile).not.toHaveBeenCalled();
    expect(folder.discard).toHaveBeenCalledTimes(1);
    expect(folder.finish).not.toHaveBeenCalled();
  });

  it('regression: a host that has a folder picker is not asked for a folder when the paths conflict', async () => {
    const openSaveFolder = vi.fn();
    const openSaveTarget = vi.fn();
    const files = filesWith({ openSaveFolder, openSaveTarget, hasFolderPicker: () => true });
    const error = await openArtifactExport([entry(LARGE, 'a.gguf'), entry(LARGE, 'A.gguf')], files).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'artifactPathsConflict', detail: 'a.gguf, A.gguf' });
    expect(openSaveFolder).not.toHaveBeenCalled();
    expect(openSaveTarget).not.toHaveBeenCalled();
  });

  it('regression: conflicting paths still export per file where the host has no folder picker', async () => {
    const openSaveTarget = vi.fn(async (_name: string) => recordingTarget().target);
    const files = filesWith({ openSaveFolder: async () => null, openSaveTarget, hasFolderPicker: () => false });
    const destination = await openArtifactExport([entry(LARGE, 'a.gguf'), entry(LARGE, 'A.gguf')], files);
    expect(openSaveTarget.mock.calls.map((call) => call[0])).toEqual(['a.gguf', 'A.gguf']);
    expect(destination.keepsSaved).toBe(true);
  });

  it('regression: a nested set of distinct files still exports into the folder', async () => {
    const { folder, opened } = recordingFolder();
    const paths = ['lora/adapter_config.json', 'lora/adapter_model.safetensors', 'README.md', 'lora/README.md'];
    const destination = await openArtifactExport(paths.map((path) => entry(LARGE, path)), filesWith({ openSaveFolder: async () => folder }));
    for (const index of paths.keys()) await destination.targetOf(index);
    expect(opened).toEqual(paths);
    expect(folder.discard).not.toHaveBeenCalled();
  });

  it('regression: a discard that fails is reported and never replaces the conflict', async () => {
    const { folder } = recordingFolder();
    const refusal = new Error('the folder is locked');
    vi.mocked(folder.discard).mockRejectedValueOnce(refusal);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const error = await openArtifactExport([entry(LARGE, 'a.gguf'), entry(LARGE, 'A.gguf')], filesWith({ openSaveFolder: async () => folder })).catch((e: unknown) => e);
      expect(error).toMatchObject({ code: 'artifactPathsConflict', detail: 'a.gguf, A.gguf' });
      expect(warn).toHaveBeenCalledWith(expect.any(String), refusal);
    } finally {
      warn.mockRestore();
    }
  });

  it('opens no target for a small file (it is saved as a Blob)', async () => {
    const openSaveTarget = vi.fn();
    expect(await (await openArtifactExport([entry(10)], filesWith({ openSaveTarget }))).targetOf(0)).toBeNull();
    expect(openSaveTarget).not.toHaveBeenCalled();
  });

  it('regression: on the per-file fallback, a later refused picker fails with the localized error and aborts what it opened', async () => {
    const opened = recordingTarget();
    const openSaveTarget = vi.fn().mockResolvedValueOnce(opened.target).mockResolvedValueOnce(null);
    const error = await openArtifactExport([entry(LARGE, 'a.gguf'), entry(LARGE + 1, 'b.gguf')], filesWith({ openSaveTarget }))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StudioError);
    expect((error as StudioError).code).toBe('artifactTooLargeForBrowser');
    expect(opened.state.aborted).toBe(true);
  });

  it('regression: a host with no streaming port at all refuses a large file too', async () => {
    const error = await openArtifactExport([entry(LARGE)], filesWith({})).catch((e: unknown) => e);
    expect((error as StudioError).code).toBe('artifactTooLargeForBrowser');
  });
});

describe('saveArtifactFile', () => {
  it('regression: a large file streams into its opened target, which is closed only after the digest verified', async () => {
    const { target, state } = recordingTarget();
    const saveBlob = vi.fn();
    // The verifier sees 10 bytes: the entry says 10, so this is a clean save into the target.
    await saveArtifactFile(new Response('gguf-bytes'), entry(10), filesWith({ saveBlob }), target);
    expect(state).toEqual({ written: 'gguf-bytes', closed: true, aborted: false });
    expect(saveBlob).not.toHaveBeenCalled();
  });

  it('regression: a digest mismatch ABORTS the target — no partial file stands as a success', async () => {
    const { target, state } = recordingTarget();
    const error = await saveArtifactFile(new Response('tampered!!'), entry(10), filesWith({}), target).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StudioError);
    expect((error as StudioError).code).toBe('artifactDigestMismatch');
    expect(state.closed).toBe(false);
    expect(state.aborted).toBe(true);
  });

  it('regression: a small file with no target is verified, then saved as one Blob', async () => {
    const saveBlob = vi.fn();
    await saveArtifactFile(new Response('gguf-bytes'), entry(10), filesWith({ saveBlob }), null);
    expect(await (saveBlob.mock.calls[0]![0] as Blob).text()).toBe('gguf-bytes');
    expect(saveBlob.mock.calls[0]![1]).toBe('weights.gguf');
  });

  it('regression: a large file with no target is never collected into a Blob', async () => {
    const saveBlob = vi.fn();
    const error = await saveArtifactFile(new Response('gguf-bytes'), entry(BLOB_SAVE_MAX_BYTES + 1), filesWith({ saveBlob }), null).catch((e: unknown) => e);
    expect((error as StudioError).code).toBe('artifactTooLargeForBrowser');
    expect(saveBlob).not.toHaveBeenCalled();
  });
});
