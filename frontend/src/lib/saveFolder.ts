/**
 * The web's Model Studio FOLDER save (`StudioFiles.openSaveFolder`): for an export with several
 * large files (a sharded GGUF, a safetensors set), ONE `showDirectoryPicker({ mode: 'readwrite' })`
 * from the click — a browser grants a picker only on a click, so a picker per file would be
 * refused after the first. Every file is then created inside the chosen folder at its manifest
 * path (`getDirectoryHandle` per `/` segment, `getFileHandle` → `createWritable`), which needs no
 * further activation.
 *
 * A manifest path is checked with the shared `isSafeArtifactPath` rule before anything is
 * created. `discard()` — the export failed — aborts open writers and removes every file and
 * subfolder this export CREATED (`saveFolderEntries.ts` decides that); a file that already existed
 * is never removed. By design, a pre-existing file keeps whatever its last CLOSED writer left: one
 * whose own write was aborted keeps its old content (an aborted writable never replaces it), but
 * one this export already overwrote with a clean close before a later file failed stays overwritten
 * — the discard does not restore the old bytes (there is no copy of them to restore).
 *
 * An INSTALL writes `tenant/<id>/`, whose `manifest.json` is the completion marker every reader
 * trusts (local-inference, bfi). It therefore:
 *  - holds that folder's lock from the existence check to `finish` or `discard`
 *    (`saveFolderLock.ts`: every tab of this origin);
 *  - shares `tenant` with exports of other artifacts, which hold other locks: one that fails to
 *    enter leaves `tenant` in place, and one whose `tenant` a discard removes makes it again;
 *  - enters no folder and writes no file that was there before it, or that another writer made;
 *  - writes the marker last, and commits it only while every payload is still as this export left it;
 *  - removes no payload while a marker it could not remove stands over them.
 * The marker's last check and its commit are two calls: a program outside this origin that changes a
 * payload between them is not seen. The API has no atomic form of it.
 *
 * `openFile`, `finish` and `discard` take turns, in the order they were called: a discard during a
 * finish waits for it and keeps a completed export; a finish after a discard is refused.
 */
import { collidingPaths } from '@builderforce/model-artifact';
import { StudioError, TENANT_MANIFEST_SIDECAR, type ArtifactManifest, type SaveFolder, type SaveTarget } from '@builderforce/model-studio';
import { isSafeArtifactId, isSafeArtifactPath } from '@seanhogg/builderforce-local-inference';
import { createOwnedEntries, found, isDomError, reportDiscardFailure, takenByOther, type FolderHandle } from './saveFolderEntries';
import { lockInstall, type ReleaseInstallLock } from './saveFolderLock';

export type { FolderHandle };

interface DirectoryPickerWindow {
  showDirectoryPicker?(options: { mode: 'readwrite' }): Promise<FolderHandle>;
}

/**
 * Open the destination folder. The picker is called IMMEDIATELY (the caller is the click).
 * `'cancelled'` when dismissed; `null` where the browser has no folder picker (or refused it):
 * the Studio then opens a file picker per file.
 */
export async function openSaveFolder(install?: ArtifactManifest): Promise<SaveFolder | 'cancelled' | null> {
  const picker = typeof window === 'undefined' ? undefined : (window as unknown as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) return null;
  let root: FolderHandle;
  try {
    root = await picker.call(window, { mode: 'readwrite' });
  } catch (error) {
    if (isDomError(error, 'AbortError')) return 'cancelled';
    if (isDomError(error, 'SecurityError')) return null;
    throw error;
  }
  return saveFolderOver(root, install);
}

const invalidState = () => new DOMException('SaveFolder', 'InvalidStateError');

/** Runs steps one at a time, in call order; each caller gets its own step's result or failure. */
function createTurns(): <T>(step: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (step) => {
    const turn = last.then(step);
    // error-logging: the step's failure goes to its caller through `turn`; the next step only waits.
    last = turn.then(() => undefined, () => undefined);
    return turn;
  };
}

/** A {@link SaveFolder} over a picked directory handle. */
export function saveFolderOver(root: FolderHandle, install?: ArtifactManifest): SaveFolder {
  const owned = createOwnedEntries();
  /** The install's own folder, as a path in the picked folder; nothing for a plain export. */
  const installPath = install && `tenant/${install.id}`;
  const inRoot = (path: string) => (installPath ? `${installPath}/${path}` : path);
  const inTurn = createTurns();
  const open = new Set<WritableStreamDefaultWriter<Uint8Array>>();
  const closing = new Set<Promise<void>>();
  const committed = new Set<string>();
  /** Where the files go: the picked folder, or an install's own folder once it is entered. */
  let destination = install ? undefined : root;
  let release: ReleaseInstallLock | undefined;
  let finished = false;
  let discarded = false;
  let discarding: Promise<void> | undefined;

  const unlock = async (): Promise<void> => {
    const free = release;
    release = undefined;
    await free?.().catch(reportDiscardFailure('the export lock'));
  };

  /** `tenant/<id>`, created. */
  const createInstallFolder = async (id: string): Promise<FolderHandle> => {
    const path = `tenant/${id}`;
    // No path for `tenant`: one left behind blocks nothing, and the person must not be told to delete it.
    const tenant = await owned.folder(root, 'tenant');
    const folder = await owned.folder(tenant.dir, id, path);
    if (!folder.owned) throw takenByOther(path);
    return folder.dir;
  };

  /** Create `tenant/<id>` under its lock. A folder already there — a previous install — is refused, never entered. */
  const enterInstall = async ({ id, files }: ArtifactManifest): Promise<FolderHandle> => {
    if (!isSafeArtifactId(id)) throw new StudioError('artifactPathUnsafe', id);
    const conflict = collidingPaths(files.map((file) => file.path));
    if (conflict) throw new StudioError('artifactPathsConflict', conflict.join(', '));
    release = await lockInstall(root.name ?? '', id);
    if (!release) throw new StudioError('artifactExportInProgress', root.name ?? id);
    try {
      return await createInstallFolder(id).catch((error: unknown) => {
        if (!isDomError(error, 'NotFoundError')) throw error;
        // Another artifact's discard removed the empty `tenant` in between: made again, once.
        owned.forget();
        return createInstallFolder(id);
      });
    } catch (error) {
      // An empty `tenant` stays: removed later, without the lock, it could go from under another export.
      owned.forget();
      await unlock();
      throw error;
    }
  };

  const writeTarget = async (into: FolderHandle, path: string): Promise<SaveTarget> => {
    const segments = path.split('/');
    const name = segments.pop()!;
    let dir = into;
    for (const [depth, segment] of segments.entries()) {
      const at = inRoot(segments.slice(0, depth + 1).join('/'));
      const sub = await owned.folder(dir, segment, at);
      if (install && !sub.owned) throw takenByOther(at);
      dir = sub.dir;
    }
    const file = await owned.file(dir, name, inRoot(path));
    if (install && !file.created) throw takenByOther(inRoot(path));
    const writer = (await file.handle.createWritable()).getWriter();
    open.add(writer);
    let bytes = 0;
    const commit = async (): Promise<void> => {
      await writer.close();
      await file.committed(bytes);
      committed.add(path);
      open.delete(writer);
    };
    return {
      write: async (chunk) => {
        await writer.write(chunk);
        bytes += chunk.byteLength;
      },
      close: async () => {
        const commitment = commit();
        closing.add(commitment);
        await commitment.finally(() => closing.delete(commitment));
      },
      abort: async (reason) => {
        open.delete(writer);
        await writer.abort(reason);
      },
    };
  };

  /** The completion marker, committed over the full, untouched set or not at all. */
  const publish = async (manifest: ArtifactManifest): Promise<void> => {
    if (!destination || committed.size !== manifest.files.length ||
        manifest.files.some((file) => !committed.has(file.path))) throw invalidState();
    const marker = await writeTarget(destination, TENANT_MANIFEST_SIDECAR);
    await marker.write(new TextEncoder().encode(JSON.stringify(manifest)));
    await owned.assertUntouched();
    await marker.close();
  };

  /** Remove what this export created — unless a completed install's marker stands over it. */
  const removeCreated = async (): Promise<void> => {
    if (install && destination) {
      const folder = destination;
      await owned.remove({ parent: folder, name: TENANT_MANIFEST_SIDECAR });
      if (await found(() => folder.getFileHandle(TENANT_MANIFEST_SIDECAR))) throw takenByOther(inRoot(TENANT_MANIFEST_SIDECAR));
    }
    await owned.remove();
  };

  return {
    openFile: (path) => inTurn(async () => {
      if (finished || discarding) throw invalidState();
      if (install && !install.files.some((file) => file.path === path)) throw new StudioError('artifactPathUnsafe', path);
      if (!isSafeArtifactPath(path)) throw new StudioError('artifactPathUnsafe', path);
      destination ??= await enterInstall(install!);
      const target = await writeTarget(destination, path);
      // Discarded while it opened: the discard, next in turn, aborts the writer and removes the file.
      if (discarding) throw invalidState();
      return target;
    }),
    discard: () => (discarding ??= inTurn(async () => {
      if (finished) return;
      discarded = true;
      const aborts = await Promise.allSettled([...open].map((writer) => writer.abort()));
      for (const result of aborts) if (result.status === 'rejected') reportDiscardFailure('an open file')(result.reason);
      // A close already under way settles first, so what it committed is known. Its caller has its failure.
      await Promise.allSettled(closing);
      open.clear();
      // A browser that refuses a step leaves the entry: REPORTED, never thrown over the export's own failure.
      await removeCreated().catch(reportDiscardFailure(installPath ?? 'the files'));
      owned.forget();
      await unlock();
    })),
    // A failed finish leaves the export open, for its `discard`.
    finish: () => inTurn(async () => {
      // `discarding` alone does not refuse: a discard called after this finish waits for its turn.
      if (finished || discarded || open.size > 0) throw invalidState();
      if (install) await publish(install);
      // A late discard must never remove a completed export.
      finished = true;
      owned.forget();
      await unlock();
    }),
  };
}
