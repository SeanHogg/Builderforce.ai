/**
 * The composer commands' workspace port over a WEB workspace (`WorkspaceFileStore`) — the same port the
 * VS Code extension satisfies over a folder on disk, so `/starter-kit` writes through ONE executor
 * (`@builderforce/composer-commands`) on both surfaces.
 *
 * A web workspace is ONE project: `folders()` is that project, rooted at `/`, and a path is the store's
 * project-relative path. Nothing here is a second writer: every write goes through `store.write`, then the
 * workspace-files event tells the editor and preview to re-read (`notifyWorkspaceFilesChanged`).
 *
 * One port is made PER COMMAND RUN: it lists the store once (a durable store lists over the network) and keeps
 * that listing current as it writes, so a kit of fifty files costs one listing, not fifty.
 */
import {
  TargetExistsError,
  WriteRefusedError,
  type ComposerWorkspacePort,
  type PathKind,
  type WorkspaceFolderRef,
  type WriteRefusal,
} from '@builderforce/composer-commands';
import { notifyWorkspaceFilesChanged } from '@/lib/workspaceFileEvents';
import type { WorkspaceFileStore } from './workspaceFileStore';

/** The one folder of a web workspace. */
export const WEB_WORKSPACE_ROOT = '/';

/** Quiet period after the last write before the editor is told to re-read (a kit writes many files in a row). */
export const NOTIFY_QUIET_MS = 120;

export interface StoreWorkspacePortDeps {
  store: WorkspaceFileStore;
  /** The project's display name — the folder's name in replies. */
  name: string;
  /** The person's approval, through the app's confirm primitive. */
  confirm: (message: string, approve: string) => Promise<boolean>;
}

/** A path as the store spells it: forward slashes, no leading or trailing slash. */
export function storePath(file: string): string {
  return file.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
}

const hasParentSegment = (relative: string): boolean => relative.split('/').includes('..');

export function createStoreWorkspacePort({ store, name, confirm }: StoreWorkspacePortDeps): ComposerWorkspacePort {
  const folder: WorkspaceFolderRef = { name, path: WEB_WORKSPACE_ROOT };
  let listing: Promise<Set<string>> | null = null;
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const files = (): Promise<Set<string>> => {
    listing ??= store.list().then((entries) => new Set(entries.filter((entry) => entry.type !== 'directory').map((entry) => storePath(entry.path))));
    return listing;
  };
  // A failed listing is not cached: the next call asks the store again.
  const filesOrReset = async (): Promise<Set<string>> => {
    try {
      return await files();
    } catch (error) {
      listing = null;
      throw error;
    }
  };

  const flush = (): void => {
    timer = undefined;
    const paths = [...pending];
    pending.clear();
    notifyWorkspaceFilesChanged(store.id, paths);
  };
  const scheduleNotify = (relative: string): void => {
    pending.add(relative);
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, NOTIFY_QUIET_MS);
  };

  const kindOf = async (file: string): Promise<PathKind | undefined> => {
    const relative = storePath(file);
    const all = await filesOrReset();
    if (relative === '') return 'directory';
    if (all.has(relative)) return 'file';
    const prefix = `${relative}/`;
    for (const entry of all) if (entry.startsWith(prefix)) return 'directory';
    return undefined;
  };

  return {
    folders: () => [folder],
    // The web has no remote extension host: nothing here is "remote".
    remoteName: () => undefined,
    pickFolder: async () => folder,
    listDir: async (dir) => {
      const base = storePath(dir);
      const prefix = base === '' ? '' : `${base}/`;
      const names = new Set<string>();
      for (const entry of await filesOrReset()) {
        if (!entry.startsWith(prefix)) continue;
        const first = entry.slice(prefix.length).split('/')[0];
        if (first) names.add(first);
      }
      return [...names];
    },
    exists: async (file) => (await kindOf(file)) !== undefined,
    stat: kindOf,
    realPath: async (file) => file,
    readText: async (file) => {
      const relative = storePath(file);
      if (!(await filesOrReset()).has(relative)) return undefined;
      return store.read(relative);
    },
    // A web path cannot be a link; it can still name something above the project.
    checkWrites: async (relatives): Promise<WriteRefusal[]> =>
      relatives.filter((file) => hasParentSegment(storePath(file))).map((file) => ({ file, reason: 'outside-folder' as const })),
    writeText: async (file, text) => {
      const relative = storePath(file);
      if (hasParentSegment(relative)) throw new WriteRefusedError([{ file, reason: 'outside-folder' }]);
      await store.write(relative, text);
      (await filesOrReset()).add(relative);
      scheduleNotify(relative);
    },
    move: async (from, to) => {
      const source = storePath(from);
      const target = storePath(to);
      // The same containment as a write: a move may not read from, or land at, a path above the project.
      const escaping = [{ file: from, relative: source }, { file: to, relative: target }].filter(({ relative }) => hasParentSegment(relative));
      if (escaping.length > 0) throw new WriteRefusedError(escaping.map(({ file }) => ({ file, reason: 'outside-folder' as const })));
      if ((await filesOrReset()).has(target)) throw new TargetExistsError(to);
      const content = await store.read(source);
      await store.write(target, content);
      await store.remove(source);
      const all = await filesOrReset();
      all.delete(source);
      all.add(target);
      scheduleNotify(source);
      scheduleNotify(target);
    },
    confirm,
  };
}
