/**
 * The web's Model Studio STREAMED file save (`StudioFiles.openSaveTarget`): the File System Access
 * save picker, written chunk by chunk, so a multi-GB model is never held in memory. Kept out of
 * the generic `download.ts` helper so that one imports nothing from `@builderforce/model-studio`.
 */
import { StudioError, type SaveTargetOpening } from '@builderforce/model-studio';
import { recordedFailure } from '@/lib/reportError';

/** The File System Access save picker, where the browser has one (Chromium). */
export interface SavePickerHandle {
  createWritable(): Promise<WritableStream<Uint8Array>>;
  /** Chromium's `FileSystemHandle.remove()`; absent elsewhere. */
  remove?(): Promise<void>;
}

interface SavePickerWindow {
  showSaveFilePicker?(options: { suggestedName?: string }): Promise<SavePickerHandle>;
}

/**
 * Open a file the person picks, to be written chunk by chunk. The picker is called IMMEDIATELY —
 * the caller invokes this from the click, before any fetch, so the click's user activation is
 * still live. Only `close()` commits the file; `abort()` discards it.
 *
 * Answers `'cancelled'` when the person dismisses the picker, and `null` when this browser
 * cannot stream to disk (no picker, or it refused one): the caller then saves only a small file,
 * as a Blob. A picked file that cannot be opened for writing is removed again (the picker
 * already created it, empty), and the opening failure is the error that surfaces.
 */
export async function openSaveTarget(filename: string): Promise<SaveTargetOpening> {
  const picker = typeof window === 'undefined' ? undefined : (window as unknown as SavePickerWindow).showSaveFilePicker;
  if (!picker) return null;
  let handle: SavePickerHandle;
  try {
    handle = await picker.call(window, { suggestedName: filename });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    if (error instanceof DOMException && error.name === 'SecurityError') return null;
    throw error;
  }
  let writable: WritableStream<Uint8Array>;
  try {
    writable = await handle.createWritable();
  } catch (error) {
    // A removal the browser refuses is reported by `removePicked`; the opening failure surfaces.
    await removePicked(handle, filename);
    throw error;
  }
  const writer = writable.getWriter();
  return {
    write: (chunk) => writer.write(chunk),
    close: () => writer.close(),
    abort: async (reason) => {
      try {
        await writer.abort(reason);
      } finally {
        // The picker already created the (empty) file: an aborted save removes it too.
        await removeAbandoned(handle, filename);
      }
    },
  };
}

/**
 * Remove the file the picker created; false when it stays. A browser without
 * `FileSystemFileHandle.remove`, or one that refuses it, leaves the empty file: REPORTED.
 */
async function removePicked(handle: SavePickerHandle, filename: string): Promise<boolean> {
  const report = recordedFailure(`Removing the abandoned download ${filename}`, undefined);
  if (!handle.remove) {
    report(new Error('this browser cannot remove a picked file'));
    return false;
  }
  try {
    await handle.remove();
    return true;
  } catch (error) {
    report(error);
    return false;
  }
}

/** {@link removePicked} after an aborted save: a file that stays is told to the person (`artifactPartialFileRemains`). */
async function removeAbandoned(handle: SavePickerHandle, filename: string): Promise<void> {
  if (!(await removePicked(handle, filename))) throw new StudioError('artifactPartialFileRemains', filename);
}
