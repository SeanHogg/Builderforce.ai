// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArtifactManifest, SaveFolder } from '@builderforce/model-studio';
import { saveFolderOver, type FolderHandle } from './saveFolder';

/**
 * Who owns an installation folder (`tenant/<id>`) when more than one writer reaches it. The fake
 * disk behaves like the real API where it matters: every lookup answers a NEW handle, a create
 * answers an existing entry too, a folder with something in it is not removed, and another writer
 * can act right before any operation ({@link Disk.before}).
 */

const reported = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/reportError', () => ({
  recordedFailure: (what: string, fallback: unknown) => () => {
    reported.push(what);
    return fallback;
  },
}));

type Operation = 'lookup' | 'create' | 'check' | 'commit' | 'remove';

class Disk {
  /** Path → content; `null` is a folder. */
  private readonly entries = new Map<string, { text: string | null; at: number }>();
  private readonly hooks: Array<{ key: string; act: () => void | Promise<void> }> = [];
  private clock = 0;

  /** Runs `act` once, right before this disk next performs `operation` on `path`. */
  before(operation: Operation, path: string, act: () => void | Promise<void>): void {
    this.hooks.push({ key: `${operation} ${path}`, act });
  }

  /** What another program does: no lock, no handle. */
  put(path: string, text: string | null): void {
    const parent = path.split('/').slice(0, -1).join('/');
    if (parent && !this.entries.has(parent)) this.put(parent, null);
    this.entries.set(path, { text, at: ++this.clock });
  }
  delete(path: string): void { this.entries.delete(path); }
  read(path: string): string | null | undefined { return this.entries.get(path)?.text; }
  list(): string[] { return [...this.entries.keys()].sort(); }

  async reach(operation: Operation, path: string): Promise<void> {
    const at = this.hooks.findIndex((hook) => hook.key === `${operation} ${path}`);
    if (at >= 0) await this.hooks.splice(at, 1)[0]!.act();
  }

  private async open(path: string, folder: boolean, create: boolean): Promise<void> {
    await this.reach(create ? 'create' : 'lookup', path);
    const entry = this.entries.get(path);
    if (entry && (entry.text === null) !== folder) throw new DOMException(path, 'TypeMismatchError');
    if (!entry && !create) throw new DOMException(path, 'NotFoundError');
    // As in a browser, a create does not make the parent again.
    const parent = path.split('/').slice(0, -1).join('/');
    if (parent && !this.entries.has(parent)) throw new DOMException(path, 'NotFoundError');
    if (!entry) this.put(path, folder ? null : '');
  }

  folder(path = '', name = 'models') {
    const at = (child: string) => (path ? `${path}/${child}` : child);
    const reach = this.reach.bind(this);
    const inside = () => this.list().filter((entry) => entry.startsWith(at('')) && !entry.slice(at('').length).includes('/'));
    const handle = {
      path,
      name,
      getDirectoryHandle: async (child: string, options?: { create?: boolean }): Promise<FolderHandle> => {
        await this.open(at(child), true, options?.create === true);
        return this.folder(at(child), child);
      },
      getFileHandle: async (child: string, options?: { create?: boolean }) => {
        await this.open(at(child), false, options?.create === true);
        return this.file(at(child));
      },
      removeEntry: async (child: string) => {
        await this.reach('remove', at(child));
        if (!this.entries.has(at(child))) throw new DOMException(child, 'NotFoundError');
        if (this.list().some((entry) => entry.startsWith(`${at(child)}/`))) throw new DOMException(child, 'InvalidModificationError');
        this.entries.delete(at(child));
      },
      keys: async function* (this: void) { await reach('check', path); for (const entry of inside()) yield entry.slice(at('').length); },
      isSameEntry: async (other: unknown) => (other as { path?: string }).path === path,
    };
    return handle;
  }

  private file(path: string) {
    return {
      path,
      isSameEntry: async (other: unknown) => (other as { path?: string }).path === path,
      getFile: async () => {
        await this.reach('check', path);
        const entry = this.entries.get(path);
        if (!entry) throw new DOMException(path, 'NotFoundError');
        return { size: new TextEncoder().encode(entry.text ?? '').length, lastModified: entry.at };
      },
      createWritable: async () => {
        let content = '';
        const decoder = new TextDecoder();
        return new WritableStream<Uint8Array>({
          write: (chunk) => { content += decoder.decode(chunk); },
          close: async () => {
            await this.reach('commit', path);
            this.put(path, content);
          },
        });
      },
    };
  }
}

/** `navigator.locks` for every tab of one origin (only `ifAvailable`, all this uses). */
function webLocks() {
  const held = new Set<string>();
  return {
    held,
    async request(name: string, _options: unknown, callback: (lock: unknown) => Promise<unknown> | unknown) {
      if (held.has(name)) return callback(null);
      held.add(name);
      try {
        return await callback({ name });
      } finally {
        held.delete(name);
      }
    },
  };
}

const manifest = (id: string, ...paths: string[]) =>
  ({ id, format: 'gguf', files: paths.map((path) => ({ path })) }) as unknown as ArtifactManifest;
const ABC = manifest('abc', 'a.gguf', 'b.gguf');
const DIR = 'tenant/abc';
const MARKER = `${DIR}/manifest.json`;

async function save(folder: SaveFolder, path: string, text = `bytes of ${path}`): Promise<void> {
  const target = await folder.openFile(path);
  await target.write(new TextEncoder().encode(text));
  await target.close();
}

const taken = { name: 'InvalidModificationError' };
const over = { name: 'InvalidStateError' };

beforeEach(() => { reported.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); });

describe.each(['Web Locks', 'no navigator.locks'])('installation ownership (%s)', (kind) => {
  let disk: Disk;
  beforeEach(() => {
    disk = new Disk();
    vi.stubGlobal('navigator', kind === 'Web Locks' ? { locks: webLocks() } : {});
  });

  it('regression: of two simultaneous exports of one artifact to one folder, exactly one enters it', async () => {
    const tabs = [saveFolderOver(disk.folder(), ABC), saveFolderOver(disk.folder(), ABC)];
    const opened = await Promise.allSettled(tabs.map((tab) => tab.openFile('a.gguf')));
    expect(opened.map((result) => result.status)).toEqual(['fulfilled', 'rejected']);
    expect(opened[1]).toMatchObject({ reason: { code: 'artifactExportInProgress', detail: 'models' } });

    await tabs[1]!.discard();
    const first = (opened[0] as PromiseFulfilledResult<Awaited<ReturnType<SaveFolder['openFile']>>>).value;
    await first.write(new TextEncoder().encode('A'));
    await first.close();
    await save(tabs[0]!, 'b.gguf', 'B');
    await tabs[0]!.finish();
    expect(disk.list()).toEqual(['tenant', DIR, `${DIR}/a.gguf`, `${DIR}/b.gguf`, MARKER]);
    expect(disk.read(`${DIR}/a.gguf`)).toBe('A');
  });

  it('regression: the lock lasts from the first file to finish or discard, then the next export may start', async () => {
    const failing = saveFolderOver(disk.folder(), ABC);
    await save(failing, 'a.gguf');
    await expect(saveFolderOver(disk.folder(), ABC).openFile('a.gguf')).rejects.toMatchObject({ code: 'artifactExportInProgress' });
    await failing.discard();
    expect(disk.list()).toEqual([]);

    const next = saveFolderOver(disk.folder(), ABC);
    await save(next, 'a.gguf');
    await save(next, 'b.gguf');
    await next.finish();
    // Free again, so the refusal is now the installation itself.
    await expect(saveFolderOver(disk.folder(), ABC).openFile('a.gguf')).rejects.toMatchObject(taken);
    expect(disk.read(MARKER)).toBe(JSON.stringify(ABC));
  });

  it('one export fails while another artifact installs beside it, and only its own files go', async () => {
    const failing = saveFolderOver(disk.folder(), ABC);
    const other = saveFolderOver(disk.folder(), manifest('xyz', 'x.gguf'));
    await save(failing, 'a.gguf');
    await save(other, 'x.gguf');
    await Promise.all([failing.discard(), other.finish()]);
    expect(disk.list()).toEqual(['tenant', 'tenant/xyz', 'tenant/xyz/manifest.json', 'tenant/xyz/x.gguf']);
  });
});

describe('installation ownership against a writer outside this origin', () => {
  let disk: Disk;
  beforeEach(() => { disk = new Disk(); });

  it('regression: a folder another writer makes between lookup and create is refused and left alone', async () => {
    disk.before('create', DIR, () => disk.put(`${DIR}/theirs.part`, 'theirs'));
    const folder = saveFolderOver(disk.folder(), ABC);
    await expect(folder.openFile('a.gguf')).rejects.toMatchObject(taken);
    await folder.discard();
    expect(disk.list()).toEqual(['tenant', DIR, `${DIR}/theirs.part`]);
  });

  it.each([
    ['a payload another writer makes before our lookup', 'lookup'],
    ['regression: a payload another writer makes before our create', 'create'],
  ] as const)('%s is not overwritten or removed', async (_what, moment) => {
    const folder = saveFolderOver(disk.folder(), ABC);
    await save(folder, 'a.gguf');
    disk.before(moment, `${DIR}/b.gguf`, () => disk.put(`${DIR}/b.gguf`, 'theirs'));
    await expect(folder.openFile('b.gguf')).rejects.toMatchObject(taken);
    await folder.discard();
    expect(disk.list()).toEqual(['tenant', DIR, `${DIR}/b.gguf`]);
    expect(disk.read(`${DIR}/b.gguf`)).toBe('theirs');
  });

  it('regression: a subfolder another writer makes inside the installation is not entered', async () => {
    const folder = saveFolderOver(disk.folder(), manifest('abc', 'a.gguf', 'shards/b.gguf'));
    await save(folder, 'a.gguf');
    disk.put(`${DIR}/shards/theirs`, 'theirs');
    await expect(folder.openFile('shards/b.gguf')).rejects.toMatchObject(taken);
    await folder.discard();
    expect(disk.read(`${DIR}/shards/theirs`)).toBe('theirs');
  });

  it('two files of one subfolder still install', async () => {
    const nested = manifest('abc', 'shards/one/a.gguf', 'shards/one/b.gguf');
    const folder = saveFolderOver(disk.folder(), nested);
    for (const { path } of nested.files) await save(folder, path);
    await folder.finish();
    expect(disk.read(MARKER)).toBe(JSON.stringify(nested));
  });

  it.each([
    ['replaced', () => disk.put(`${DIR}/a.gguf`, 'theirs'), 'theirs'],
    ['removed', () => disk.delete(`${DIR}/a.gguf`), undefined],
  ] as const)('regression: a payload %s before the marker commits is never published, and cleanup keeps what is theirs', async (_what, act, left) => {
    const folder = saveFolderOver(disk.folder(), ABC);
    await save(folder, 'a.gguf');
    await save(folder, 'b.gguf');
    disk.before('create', MARKER, act);
    await expect(folder.finish()).rejects.toMatchObject({ ...taken, code: 'artifactFileChanged', detail: `${DIR}/a.gguf` });
    await folder.discard();
    expect(disk.read(MARKER)).toBeUndefined();
    expect(disk.read(`${DIR}/b.gguf`)).toBeUndefined();
    expect(disk.read(`${DIR}/a.gguf`)).toBe(left);
    expect(reported.some((what) => what.includes('a.gguf'))).toBe(true);
  });

  it('regression: cleanup cannot take the files of an installation someone else completed in the folder', async () => {
    const folder = saveFolderOver(disk.folder(), ABC);
    await save(folder, 'a.gguf');
    await save(folder, 'b.gguf');
    disk.before('lookup', MARKER, () => disk.put(MARKER, '{"theirs":true}'));
    await expect(folder.finish()).rejects.toMatchObject(taken);
    await folder.discard();
    expect(disk.list()).toEqual(['tenant', DIR, `${DIR}/a.gguf`, `${DIR}/b.gguf`, MARKER]);
    expect(disk.read(MARKER)).toBe('{"theirs":true}');
    expect(reported).toHaveLength(1);
  });

  it('regression: a set whose paths collide on some computer is refused before anything is created', async () => {
    const folder = saveFolderOver(disk.folder(), manifest('abc', 'README.md', 'readme.md'));
    await expect(folder.openFile('README.md')).rejects.toMatchObject({ code: 'artifactPathsConflict', detail: 'README.md, readme.md' });
    expect(disk.list()).toEqual([]);
  });
});

describe('an installation that cannot start or go on', () => {
  let disk: Disk;
  let folder: SaveFolder;
  beforeEach(() => {
    disk = new Disk();
    folder = saveFolderOver(disk.folder(), ABC);
  });
  const unreadable = new DOMException('locked', 'NotReadableError');
  const fail = () => { throw unreadable; };

  it('regression: a refusal is the coded studio error, naming the path from the chosen folder', async () => {
    disk.put(`${DIR}/old.gguf`, 'old');
    await expect(folder.openFile('a.gguf')).rejects.toMatchObject({ ...taken, code: 'artifactFolderTaken', detail: DIR });

    const nested = saveFolderOver(disk.folder(), manifest('nested', 'shards/a.gguf', 'b.gguf'));
    await save(nested, 'b.gguf');
    await expect(nested.openFile('b.gguf')).rejects.toMatchObject({ code: 'artifactFolderTaken', detail: 'tenant/nested/b.gguf' });
    disk.put('tenant/nested/shards', null);
    await expect(nested.openFile('shards/a.gguf')).rejects.toMatchObject({ code: 'artifactFolderTaken', detail: 'tenant/nested/shards' });
  });

  it('regression: an export that fails to enter leaves the shared tenant folder to the others', async () => {
    disk.before('create', DIR, fail);
    await expect(folder.openFile('a.gguf')).rejects.toBe(unreadable);
    await folder.discard();
    expect(disk.list()).toEqual(['tenant']);
  });

  it('regression: a tenant folder another artifact\'s discard removes in between is made again', async () => {
    const failing = saveFolderOver(disk.folder(), manifest('xyz', 'x.gguf'));
    await save(failing, 'x.gguf');
    disk.before('create', DIR, () => failing.discard());
    await save(folder, 'a.gguf');
    await save(folder, 'b.gguf');
    await folder.finish();
    expect(disk.list()).toEqual(['tenant', DIR, `${DIR}/a.gguf`, `${DIR}/b.gguf`, MARKER]);
  });

  it.each([
    ['the installation folder', DIR],
    ['a payload', `${DIR}/a.gguf`],
  ])('regression: %s that cannot be checked after its create stays, and the refusal names it', async (_what, path) => {
    disk.before('check', path, fail);
    await expect(folder.openFile('a.gguf')).rejects.toMatchObject({ code: 'artifactFolderTaken', detail: path, cause: unreadable });
    await folder.discard();
    expect(disk.list()).toContain(path);
  });
});

describe('concurrent finish and discard', () => {
  let disk: Disk;
  let folder: SaveFolder;
  beforeEach(async () => {
    disk = new Disk();
    folder = saveFolderOver(disk.folder(), ABC);
    await save(folder, 'a.gguf');
    await save(folder, 'b.gguf');
  });

  it('regression: a discard during finish waits for it and keeps the completed installation', async () => {
    let discarded: Promise<void> | undefined;
    disk.before('commit', MARKER, () => { discarded = folder.discard(); });
    await folder.finish();
    await discarded;
    expect(disk.list()).toEqual(['tenant', DIR, `${DIR}/a.gguf`, `${DIR}/b.gguf`, MARKER]);
  });

  it('a finish during discard publishes nothing', async () => {
    let finished: Promise<unknown> | undefined;
    disk.before('remove', `${DIR}/b.gguf`, () => { finished = folder.finish().catch((error: unknown) => error); });
    await folder.discard();
    expect(await finished).toMatchObject(over);
    expect(disk.list()).toEqual([]);
  });

  it('a payload still committing when discard is called is removed too', async () => {
    const other = saveFolderOver(disk.folder(), manifest('late', 'x.gguf'));
    const target = await other.openFile('x.gguf');
    await target.write(new TextEncoder().encode('X'));
    let discarded: Promise<void> | undefined;
    disk.before('commit', 'tenant/late/x.gguf', () => { discarded = other.discard(); });
    await target.close();
    await discarded;
    expect(disk.list().filter((path) => path.includes('late'))).toEqual([]);
    await folder.discard();
  });

  it('regression: a file still opening when discard is called leaves nothing behind', async () => {
    const other = saveFolderOver(disk.folder(), manifest('late', 'x.gguf'));
    const opening = other.openFile('x.gguf').catch((error: unknown) => error);
    await other.discard();
    expect(await opening).toMatchObject(over);
    expect(disk.list().filter((path) => path.includes('late'))).toEqual([]);
    await folder.discard();
  });
});
