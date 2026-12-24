/**
 * The webview half of the Model Studio's streamed save (`StudioFiles.openSaveTarget`): the
 * extension host's save dialog opens from the click (`modelStudio.saveFileOpen`), then the
 * verified download is sent in ~4 MiB chunks (`saveFileChunk`) and committed by
 * `saveFileClose` — or discarded by `saveFileClose { abort: true }` when the digest did not match
 * or the download failed. A multi-GB model is never held whole in the webview nor posted as one
 * message. The host half is `src/panels/modelStudioStreamSave.ts`.
 */
import { bytesToBase64 } from '@builderforce/base64-bytes';
import type { SaveFolder, SaveTarget, SaveTargetOpening } from '@builderforce/model-studio';

/** About this many bytes per chunk message. */
export const SAVE_CHUNK_BYTES = 4 * 1024 * 1024;

/** The bridge's request (`vscodeBridge.request`), injected. */
export type BridgeRequest = <T>(
  type:
    | 'modelStudio.saveFileOpen'
    | 'modelStudio.saveFileChunk'
    | 'modelStudio.saveFileClose'
    | 'modelStudio.saveFolderOpen'
    | 'modelStudio.saveFolderFile'
    | 'modelStudio.saveFolderDiscard'
    | 'modelStudio.saveFolderClose',
  payload?: Record<string, unknown>,
) => Promise<T>;

function joined(parts: Uint8Array[], size: number): Uint8Array {
  if (parts.length === 1) return parts[0]!;
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

/** A {@link SaveTarget} over one host save session: writes batch into ~4 MiB chunk messages. */
function sessionTarget(request: BridgeRequest, sessionId: string): SaveTarget {
  let pending: Uint8Array[] = [];
  let size = 0;
  const flush = async () => {
    if (size === 0) return;
    const chunk = joined(pending, size);
    pending = [];
    size = 0;
    await request('modelStudio.saveFileChunk', { sessionId, base64: bytesToBase64(chunk) });
  };
  return {
    async write(chunk) {
      pending.push(chunk);
      size += chunk.byteLength;
      if (size >= SAVE_CHUNK_BYTES) await flush();
    },
    async close() {
      await flush();
      await request('modelStudio.saveFileClose', { sessionId });
    },
    async abort() {
      pending = [];
      size = 0;
      await request('modelStudio.saveFileClose', { sessionId, abort: true });
    },
  };
}

/** `StudioFiles.openSaveTarget` for the VS Code webview: the host's dialog, then a chunked session. */
export function createSaveTargetOpener(request: BridgeRequest) {
  return async function openSaveTarget(filename: string, _sizeHint?: number): Promise<SaveTargetOpening> {
    const opened = await request<{ sessionId?: string; saved?: boolean }>('modelStudio.saveFileOpen', { filename });
    // No session: the person dismissed the save dialog.
    return opened.sessionId ? sessionTarget(request, opened.sessionId) : 'cancelled';
  };
}

/**
 * `StudioFiles.openSaveFolder` for the VS Code webview: the host's folder dialog
 * (`modelStudio.saveFolderOpen`), then each manifest file is a chunked session inside it
 * (`saveFolderFile { folderId, path }`; the host refuses an unsafe path and creates subfolders),
 * and `discard()` asks the host to remove what this export created (`saveFolderDiscard`).
 * `finish()` — the last file committed — tells the host the export is complete
 * (`saveFolderClose`), so closing the panel later never removes it.
 */
export function createSaveFolderOpener(request: BridgeRequest) {
  return async function openSaveFolder(): Promise<SaveFolder | 'cancelled' | null> {
    const opened = await request<{ folderId?: string; cancelled?: boolean }>('modelStudio.saveFolderOpen');
    // No folder: the person dismissed the folder dialog.
    if (!opened.folderId) return 'cancelled';
    const folderId = opened.folderId;
    return {
      async openFile(path) {
        const file = await request<{ sessionId: string }>('modelStudio.saveFolderFile', { folderId, path });
        return sessionTarget(request, file.sessionId);
      },
      async discard() {
        await request('modelStudio.saveFolderDiscard', { folderId });
      },
      async finish() {
        await request('modelStudio.saveFolderClose', { folderId });
      },
    };
  };
}
