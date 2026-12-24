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
 * subfolder this export CREATED; a file that already existed is never removed. By design, a
 * pre-existing file keeps whatever its last CLOSED writer left: one whose own write was aborted
 * keeps its old content (an aborted writable never replaces it), but one this export already
 * overwrote with a clean close before a later file failed stays overwritten — the discard does not
 * restore the old bytes (there is no copy of them to restore).
 */
import { StudioError, type SaveFolder, type SaveTarget } from '@builderforce/model-studio';
import { isSafeArtifactPath } from '@seanhogg/builderforce-local-inference';
import { recordedFailure } from '@/lib/reportError';

/** The slice of the File System Access directory handle this uses. */
export interface FolderHandle {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FolderHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<{ createWritable(): Promise<WritableStream<Uint8Array>> }>;
  removeEntry(name: string): Promise<void>;
}

interface DirectoryPickerWindow {
  showDirectoryPicker?(options: { mode: 'readwrite' }): Promise<FolderHandle>;
}

const isDomError = (error: unknown, name: string) => error instanceof DOMException && error.name === name;

/** A discard step the browser refused: reported (the background-failure report), never skipped silently. */
const reportDiscardFailure = (entry: string) => recordedFailure(`Removing ${entry} from a failed model export's folder`, undefined);

/**
 * Open the destination folder. The picker is called IMMEDIATELY (the caller is the click).
 * `'cancelled'` when dismissed; `null` where the browser has no folder picker (or refused it):
 * the Studio then opens a file picker per file.
 */
export async function openSaveFolder(): Promise<SaveFolder | 'cancelled' | null> {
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
  return saveFolderOver(root);
}

/** Whether `parent` already holds `name` (a NotFoundError says it does not). */
async function exists(lookup: () => Promise<unknown>): Promise<boolean> {
  try {
    await lookup();
    return true;
  } catch (error) {
    if (isDomError(error, 'NotFoundError') || isDomError(error, 'TypeMismatchError')) return false;
    throw error;
  }
}

/** A {@link SaveFolder} over a picked directory handle. */
export function saveFolderOver(root: FolderHandle): SaveFolder {
  /** Entries this export created, in creation order (removed in reverse on discard). */
  const created: Array<{ parent: FolderHandle; name: string }> = [];
  const open = new Set<WritableStreamDefaultWriter<Uint8Array>>();

  const subfolder = async (parent: FolderHandle, name: string): Promise<FolderHandle> => {
    const isNew = !(await exists(() => parent.getDirectoryHandle(name)));
    const dir = await parent.getDirectoryHandle(name, { create: true });
    if (isNew) created.push({ parent, name });
    return dir;
  };

  return {
    async openFile(path) {
      if (!isSafeArtifactPath(path)) throw new StudioError('artifactPathUnsafe', path);
      const segments = path.split('/');
      const name = segments.pop()!;
      let dir = root;
      for (const segment of segments) dir = await subfolder(dir, segment);
      const isNew = !(await exists(() => dir.getFileHandle(name)));
      const handle = await dir.getFileHandle(name, { create: true });
      if (isNew) created.push({ parent: dir, name });
      const writer = (await handle.createWritable()).getWriter();
      open.add(writer);
      const target: SaveTarget = {
        write: (chunk) => writer.write(chunk),
        close: async () => {
          await writer.close();
          open.delete(writer);
        },
        abort: async (reason) => {
          open.delete(writer);
          await writer.abort(reason);
        },
      };
      return target;
    },
    async discard() {
      const aborts = await Promise.allSettled([...open].map((writer) => writer.abort()));
      for (const result of aborts) if (result.status === 'rejected') reportDiscardFailure('an open file')(result.reason);
      open.clear();
      for (const { parent, name } of created.reverse()) {
        // A browser that refuses the removal leaves the entry: REPORTED, and the rest still go.
        await parent.removeEntry(name).catch(reportDiscardFailure(name));
      }
      created.length = 0;
    },
    // The browser keeps no registry of open exports that a later close could discard: nothing to forget.
    finish: async () => undefined,
  };
}
