/**
 * What ONE folder export created inside a picked folder, and the only entries its cleanup may
 * remove (`saveFolder.ts`).
 *
 * The File System Access API has no exclusive create: `{ create: true }` answers an existing entry
 * and a new one alike. So "missing, then created" is never read as ownership by itself:
 *  - a new folder must still be EMPTY, and a new file must still have no bytes, right after the
 *    create; otherwise another writer made it in between, and it is not this export's;
 *  - every file is stamped (size, modification time) after its create and after each commit. One
 *    whose stamp changed was written by someone else: it is never removed, and never published.
 *  - a folder is removed only while empty (`removeEntry` without `recursive`).
 *
 * What the API leaves open: a program that takes no part in this (another browser, the desktop app)
 * can create an entry between the lookup and the create and leave it EMPTY, or write a file between
 * its stamp check and its removal. Neither can be told apart, so in the first case an empty entry
 * is taken for this export's, and in the second the file written in that instant is removed.
 *
 * Where the check right after a create fails, nothing shows whose entry it is: it stays, and the
 * refusal names it.
 */
import { StudioError } from '@builderforce/model-studio';
import { recordedFailure } from '@/lib/reportError';

/** The slice of the File System Access file handle this uses. */
export interface FolderFileHandle {
  createWritable(): Promise<WritableStream<Uint8Array>>;
  /** Every browser with a folder picker has it; without it a file's stamp cannot be checked. */
  getFile?(): Promise<{ readonly size: number; readonly lastModified: number }>;
  isSameEntry?(other: unknown): Promise<boolean>;
}

/** The slice of the File System Access directory handle this uses. */
export interface FolderHandle {
  readonly name?: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FolderHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FolderFileHandle>;
  removeEntry(name: string): Promise<void>;
  /** Every browser with a folder picker has it; without it a new folder cannot be checked for emptiness. */
  keys?(): AsyncIterable<string>;
  isSameEntry?(other: unknown): Promise<boolean>;
}

type FileStamp = Awaited<ReturnType<NonNullable<FolderFileHandle['getFile']>>>;

interface OwnedEntry {
  readonly parent: FolderHandle;
  readonly name: string;
  /** From the picked folder, as the person is told it. */
  readonly path: string;
  readonly handle: FolderHandle | FolderFileHandle;
  /** The state this export left a file in; absent for a folder. */
  stamp?: FileStamp;
}

export const isDomError = (error: unknown, name: string) => error instanceof DOMException && error.name === name;

/** The name the browser gives a modification it cannot make. */
const NOT_OURS = 'InvalidModificationError';

/** The refusal of a `path` (from the picked folder) that is already there and not this export's, as the person is told it. */
export const takenByOther = (path: string, cause?: unknown) =>
  Object.assign(new StudioError('artifactFolderTaken', path), { name: NOT_OURS, cause });

/** The file at `path`, which this export wrote, is gone or no longer as it left it. */
const changedByOther = (path: string) => Object.assign(new StudioError('artifactFileChanged', path), { name: NOT_OURS });

/** The `check` of an entry just created at `path`. One that fails leaves the entry there: the refusal names it, given a path. */
async function checkCreated<T>(path: string | undefined, check: () => Promise<T>): Promise<T> {
  try {
    return await check();
  } catch (error) {
    // NotFoundError: gone again, so nothing was left behind.
    if (path === undefined || isDomError(error, 'NotFoundError')) throw error;
    throw takenByOther(path, error);
  }
}

/** A discard step that did not happen: reported (the background-failure report), never skipped silently. */
export const reportDiscardFailure = (entry: string) => recordedFailure(`Removing ${entry} from a failed model export's folder`, undefined);

/** What `lookup` finds, or undefined where nothing of that kind is there. */
export async function found<T>(lookup: () => Promise<T>): Promise<T | undefined> {
  try {
    return await lookup();
  } catch (error) {
    // Another kind of entry under the name: the create that follows refuses it (TypeMismatchError).
    if (isDomError(error, 'NotFoundError') || isDomError(error, 'TypeMismatchError')) return undefined;
    throw error;
  }
}

async function isEmpty(folder: FolderHandle): Promise<boolean> {
  if (!folder.keys) return true;
  for await (const _name of folder.keys()) return false;
  return true;
}

async function stampOf(handle: FolderFileHandle): Promise<FileStamp | undefined> {
  const file = await handle.getFile?.();
  return file && { size: file.size, lastModified: file.lastModified };
}

const sameStamp = (a: FileStamp | undefined, b: FileStamp | undefined) =>
  a?.size === b?.size && a?.lastModified === b?.lastModified;

export interface OwnedFile {
  readonly handle: FolderFileHandle;
  /** Whether THIS call created the file. */
  readonly created: boolean;
  /** This export committed `bytes` to the file. Throws when the file on disk is not that commit. */
  committed(bytes: number): Promise<void>;
}

export interface OwnedEntries {
  /** The subfolder `name` (at `path` in the picked folder), created when missing; `owned` when this export created it. */
  folder(parent: FolderHandle, name: string, path?: string): Promise<{ dir: FolderHandle; owned: boolean }>;
  /** The file `name` (at `path` in the picked folder), created (empty) when missing. */
  file(parent: FolderHandle, name: string, path: string): Promise<OwnedFile>;
  /** Throws when a file this export wrote is gone, or was written by someone else since. */
  assertUntouched(): Promise<void>;
  /**
   * Remove what this export created, last created first, and forget it; `where` limits both to one
   * entry. An entry that has to stay is reported, and the rest still go.
   */
  remove(where?: { parent: FolderHandle; name: string }): Promise<void>;
  /** Keep everything: nothing is removed later. */
  forget(): void;
}

export function createOwnedEntries(): OwnedEntries {
  /** In creation order: a child always follows its folder. */
  let entries: OwnedEntry[] = [];

  const ownerOf = async (handle: FolderHandle | FolderFileHandle): Promise<OwnedEntry | undefined> => {
    for (const entry of entries) if (entry.handle === handle || (await entry.handle.isSameEntry?.(handle))) return entry;
    return undefined;
  };

  const removeOne = async ({ parent, name, path, handle, stamp }: OwnedEntry): Promise<void> => {
    if (stamp && !sameStamp(stamp, await stampOf(handle as FolderFileHandle))) throw changedByOther(path);
    await parent.removeEntry(name);
  };

  return {
    async folder(parent, name, path) {
      const existing = await found(() => parent.getDirectoryHandle(name));
      if (existing) return { dir: existing, owned: (await ownerOf(existing)) !== undefined };
      const dir = await parent.getDirectoryHandle(name, { create: true });
      const owned = await checkCreated(path, () => isEmpty(dir));
      if (owned) entries.push({ parent, name, path: path ?? name, handle: dir });
      return { dir, owned };
    },

    async file(parent, name, path) {
      const existing = await found(() => parent.getFileHandle(name));
      const handle = existing ?? await parent.getFileHandle(name, { create: true });
      const stamp = await (existing ? stampOf(handle) : checkCreated(path, () => stampOf(handle)));
      const created = !existing && !stamp?.size;
      const entry: OwnedEntry | undefined = created ? { parent, name, path, handle, stamp } : await ownerOf(handle);
      if (created) entries.push(entry!);
      return {
        handle,
        created,
        async committed(bytes) {
          if (!entry) return;
          const now = await found(() => stampOf(handle));
          if (handle.getFile && now?.size !== bytes) throw changedByOther(path);
          entry.stamp = now;
        },
      };
    },

    async assertUntouched() {
      for (const { path, handle, stamp } of entries) {
        if (stamp && !sameStamp(stamp, await found(() => stampOf(handle as FolderFileHandle)))) throw changedByOther(path);
      }
    },

    async remove(where) {
      const isMeant = (entry: OwnedEntry) => !where || (entry.parent === where.parent && entry.name === where.name);
      const going = entries.filter(isMeant).reverse();
      entries = entries.filter((entry) => !isMeant(entry));
      for (const entry of going) await removeOne(entry).catch(reportDiscardFailure(entry.name));
    },

    forget() {
      entries = [];
    },
  };
}
