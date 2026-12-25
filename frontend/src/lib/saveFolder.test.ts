// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StudioError, type ArtifactManifest } from '@builderforce/model-studio';
import { openSaveFolder, saveFolderOver, type FolderHandle } from './saveFolder';

const reported = vi.hoisted(() => [] as Array<{ what: string; error: unknown }>);
vi.mock('@/lib/reportError', () => ({
  recordedFailure: (what: string, fallback: unknown) => (error: unknown) => {
    reported.push({ what, error });
    return fallback;
  },
}));

/** An in-memory File System Access directory: subfolders, files (committed on close) and removals. */
class FakeFolder implements FolderHandle {
  readonly folders = new Map<string, FakeFolder>();
  readonly files = new Map<string, string>();
  readonly removed: string[] = [];

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FolderHandle> {
    let folder = this.folders.get(name);
    if (!folder) {
      if (!options?.create) throw new DOMException(name, 'NotFoundError');
      folder = new FakeFolder();
      this.folders.set(name, folder);
    }
    return folder;
  }

  async getFileHandle(name: string, options?: { create?: boolean }) {
    if (!this.files.has(name)) {
      if (!options?.create) throw new DOMException(name, 'NotFoundError');
      this.files.set(name, '');
    }
    return {
      createWritable: async () => {
        let content = '';
        const decoder = new TextDecoder();
        return new WritableStream<Uint8Array>({
          write: (chunk) => { content += decoder.decode(chunk); },
          // A writable replaces the file only when it closes.
          close: () => { this.files.set(name, content); },
        });
      },
    };
  }

  async removeEntry(name: string): Promise<void> {
    this.removed.push(name);
    this.files.delete(name);
    this.folders.delete(name);
  }
}

const bytes = (text: string) => new TextEncoder().encode(text);

type PickerWindow = { showDirectoryPicker?: unknown };

afterEach(() => {
  delete (window as unknown as PickerWindow).showDirectoryPicker;
});

describe('openSaveFolder', () => {
  it('regression: calls the directory picker IMMEDIATELY, read-write, while the click activation is live', () => {
    const picker = vi.fn(() => new Promise(() => undefined));
    (window as unknown as PickerWindow).showDirectoryPicker = picker;
    void openSaveFolder();
    expect(picker).toHaveBeenCalledWith({ mode: 'readwrite' });
  });

  it('answers cancelled when dismissed, and null where the browser has no folder picker (the per-file fallback)', async () => {
    expect(await openSaveFolder()).toBeNull();
    (window as unknown as PickerWindow).showDirectoryPicker = async () => { throw new DOMException('x', 'AbortError'); };
    expect(await openSaveFolder()).toBe('cancelled');
  });
});

describe('saveFolderOver', () => {
  it('regression: a web install publishes the tenant manifest last and refuses to overwrite a prior install', async () => {
    const root = new FakeFolder();
    const manifest = { id: 'abc', format: 'gguf', files: [{ path: 'model.gguf' }] } as ArtifactManifest;
    const folder = saveFolderOver(root, manifest);
    const target = await folder.openFile('model.gguf');
    await target.write(new TextEncoder().encode('GGUF'));
    await target.close();
    const dir = root.folders.get('tenant')!.folders.get('abc')!;
    expect(dir.files.has('manifest.json')).toBe(false);
    await expect(folder.openFile('MANIFEST.JSON')).rejects.toBeInstanceOf(StudioError);
    await folder.finish();
    await folder.discard();
    expect(root.removed).toEqual([]);
    expect(JSON.parse(dir.files.get('manifest.json')!)).toEqual(manifest);
    await expect(folder.openFile('model.gguf')).rejects.toMatchObject({ name: 'InvalidStateError' });
    await expect(saveFolderOver(root, manifest).openFile('model.gguf')).rejects.toMatchObject({ name: 'InvalidModificationError' });
    expect(dir.files.get('model.gguf')).toBe('GGUF');
  });

  it('regression: an aborted or missing payload cannot publish an installation', async () => {
    const root = new FakeFolder();
    const manifest = { id: 'abc', format: 'gguf', files: [{ path: 'a.gguf' }, { path: 'b.gguf' }] } as ArtifactManifest;
    const folder = saveFolderOver(root, manifest);
    await (await folder.openFile('a.gguf')).close();
    await expect(folder.finish()).rejects.toMatchObject({ name: 'InvalidStateError' });
    await expect(folder.openFile('a.gguf')).rejects.toMatchObject({ name: 'InvalidModificationError' });
    const second = await folder.openFile('b.gguf');
    await expect(folder.finish()).rejects.toMatchObject({ name: 'InvalidStateError' });
    await second.abort();
    await expect(folder.finish()).rejects.toMatchObject({ name: 'InvalidStateError' });
    expect(root.folders.get('tenant')!.folders.get('abc')!.files.has('manifest.json')).toBe(false);
    await folder.discard();
    expect(root.folders.size).toBe(0);
  });

  it('regression: creates nested manifest paths as subfolders and writes each file there', async () => {
    const root = new FakeFolder();
    const folder = saveFolderOver(root);
    const shard = await folder.openFile('model/shards/model-00001.gguf');
    await shard.write(bytes('weights'));
    await shard.close();
    const tokenizer = await folder.openFile('tokenizer.json');
    await tokenizer.write(bytes('{}'));
    await tokenizer.close();

    expect(root.folders.get('model')!.folders.get('shards')!.files.get('model-00001.gguf')).toBe('weights');
    expect(root.files.get('tokenizer.json')).toBe('{}');
  });

  it('regression: refuses an unsafe manifest path (the shared isSafeArtifactPath rule) before creating anything', async () => {
    const root = new FakeFolder();
    const folder = saveFolderOver(root);
    for (const path of ['../escape.gguf', 'a/../../b', 'C:/x', 'a\\b', '']) {
      await expect(folder.openFile(path)).rejects.toBeInstanceOf(StudioError);
    }
    expect(root.folders.size).toBe(0);
    expect(root.files.size).toBe(0);
  });

  it('regression: an unsafe path fails as artifactPathUnsafe naming the path — never as an HTTP download failure', async () => {
    const error = await saveFolderOver(new FakeFolder()).openFile('../escape.gguf').catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'artifactPathUnsafe', detail: '../escape.gguf' });
  });

  it('regression: discard removes every file and subfolder the export created, and leaves what was already there', async () => {
    const root = new FakeFolder();
    root.files.set('README.md', 'theirs');
    const folder = saveFolderOver(root);
    const done = await folder.openFile('model/a.gguf');
    await done.write(bytes('a'));
    await done.close();
    const pending = await folder.openFile('model/b.gguf');
    await pending.write(bytes('partial'));
    const existing = await folder.openFile('README.md');
    await existing.write(bytes('ours'));

    await folder.discard();

    expect(root.folders.has('model')).toBe(false);
    expect(root.files.get('README.md')).toBe('theirs');
    expect(root.removed).not.toContain('README.md');
  });

  it('regression: a removal the browser refuses is REPORTED, and the rest of the discard still runs', async () => {
    reported.length = 0;
    const root = new FakeFolder();
    const folder = saveFolderOver(root);
    await (await folder.openFile('a.gguf')).close();
    await (await folder.openFile('b.gguf')).close();
    const refusal = new DOMException('locked', 'NoModificationAllowedError');
    const remove = root.removeEntry.bind(root);
    root.removeEntry = async (name: string) => {
      if (name === 'b.gguf') throw refusal;
      await remove(name);
    };

    await folder.discard();

    expect(reported).toEqual([{ what: expect.stringContaining('b.gguf'), error: refusal }]);
    expect(root.removed).toContain('a.gguf');
  });
});
