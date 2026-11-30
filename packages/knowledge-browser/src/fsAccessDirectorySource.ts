/**
 * A folder on this device through the File System Access API — `showDirectoryPicker`
 * (PRD 38 §4.7, Rovr row). Chrome offers it to extension pages (Rovr's side panel) as
 * well as to web pages; where it is missing, the host falls back to the folder upload.
 *
 * The folder is walked once per source, bounded, by `knowledgeWalk.ts` (agent-tools) — the ONE walker every
 * host uses: installs and build output are skipped without descending into them. Every text file the plan would read is
 * hashed by CONTENT through SubtleCrypto (`subtleContentHash`, equal to every other
 * host's content hash, so the API's extracted cache is shared); a file the plan skips
 * anyway is hashed from its metadata and never read for it.
 *
 * The handle types are structural (`FsDirectoryHandleLike`), so a test drives the adapter
 * with a fake tree and no browser.
 */

import type { SkippedFolder } from '@builderforce/code/walk';
import type { WalkPort } from '@builderforce/agent-tools/knowledge';
import {
  byPath, textContentHash, hashesByBytes, hashesByContent, hostRootId, metadataHash, newWalkState, subtleBytesHash, subtleContentHash, textDocument, walkKnowledgeTree,
  type ByteReadableSource, type ContentHashedSource,
} from './directorySourceKit';
import type { DirectoryProvider } from './knowledgeSource';

/** The slice of `File` the adapter reads. */
export interface FsFileLike {
  size: number;
  lastModified: number;
  text(): Promise<string>;
  /** The file's bytes: a pdf/office file's text is extracted from them by the review. */
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface FsFileHandleLike {
  kind: 'file';
  name: string;
  getFile(): Promise<FsFileLike>;
}

export interface FsDirectoryHandleLike {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<FsFileHandleLike | FsDirectoryHandleLike>;
}

/** Files walked at most, and how deep — a home folder is arbitrarily large. */
export const FS_WALK_LIMITS = { maxFiles: 5000, maxDepth: 16 };

type PickerWindow = { showDirectoryPicker?(opts?: { mode?: 'read' | 'readwrite'; id?: string }): Promise<FsDirectoryHandleLike> };

const picker = (): PickerWindow['showDirectoryPicker'] =>
  (typeof window === 'undefined' ? undefined : (window as unknown as PickerWindow).showDirectoryPicker);

/** Whether this browser context offers the File System Access folder picker. */
export function canPickDirectory(): boolean {
  return typeof picker() === 'function';
}

/**
 * Opens the folder picker — call INSIDE the user's gesture. Null when the person cancels
 * (the picker's `AbortError`) or the API is missing; any other failure is thrown.
 */
export async function pickDirectoryHandle(): Promise<FsDirectoryHandleLike | null> {
  const show = picker();
  if (!show) return null;
  try {
    return await show.call(window, { mode: 'read', id: 'builderforce-knowledge' });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return null;
    throw error;
  }
}

/** `host` prefixes the root id (`rovr:folder:<name>`). */
export function createFsAccessDirectorySource(
  handle: FsDirectoryHandleLike,
  host: string,
  limits = FS_WALK_LIMITS,
): ContentHashedSource & ByteReadableSource & { skippedFolders(): SkippedFolder[] } {
  const rootId = hostRootId(host, 'folder', handle.name);
  const files = new Map<string, FsFileHandleLike>();
  const state = newWalkState();
  let walked: Promise<void> | null = null;

  const walk = (): Promise<void> => {
    walked ??= (async () => {
      // The handles of the folders and files read so far, by root-relative path: the walk port resolves a folder through them.
      const dirs = new Map<string, FsDirectoryHandleLike>([['', handle]]);
      const handles = new Map<string, FsFileHandleLike>();
      const port: WalkPort = {
        async readDirectory(rel) {
          const dir = dirs.get(rel);
          if (!dir) throw new Error(`unknown folder: ${rel}`);
          const entries: Array<[string, 'file' | 'dir']> = [];
          for await (const entry of dir.values()) {
            const path = rel ? `${rel}/${entry.name}` : entry.name;
            if (entry.kind === 'directory') dirs.set(path, entry);
            else handles.set(path, entry);
            entries.push([entry.name, entry.kind === 'directory' ? 'dir' : 'file']);
          }
          return entries;
        },
      };
      // The ONE walker (agent-tools' `knowledgeWalk.ts`), the same rules the editor's source walks by.
      for await (const batch of walkKnowledgeTree(port, limits, state)) {
        for (const path of batch) files.set(path, handles.get(path)!);
      }
    })();
    return walked;
  };

  const source: ContentHashedSource & ByteReadableSource & { skippedFolders(): SkippedFolder[] } = {
    rootId,
    title: handle.name,
    skippedFolders: () => [...state.skipped],
    // list() hashes a text file with subtleContentHash(file.text()), equal to textContentHash of the same text.
    hashKind: 'content',
    hashOf: textContentHash,
    async *list() {
      await walk();
      for (const [path, entry] of byPath(files)) {
        const file = await entry.getFile();
        const hash = hashesByBytes(path, file.size)
          ? await subtleBytesHash(new Uint8Array(await file.arrayBuffer()))
          : hashesByContent(path, file.size)
            ? await subtleContentHash(await file.text())
            : metadataHash(path, file.size, file.lastModified);
        yield { path, hash, size: file.size };
      }
    },
    async read(path) {
      await walk();
      const entry = files.get(path);
      return textDocument(rootId, path, entry ? await (await entry.getFile()).text() : '');
    },
    // A pdf/office file's text is extracted by the review (in its worker) from these bytes, never here.
    async readBytes(path) {
      await walk();
      const entry = files.get(path);
      return entry ? new Uint8Array(await (await entry.getFile()).arrayBuffer()) : new Uint8Array();
    },
  };
  return source;
}

/** The File System Access review target ("Review a folder" → the picker). Re-reviewing a
 *  folder from an earlier session picks it again: a handle is not kept across sessions. */
export function fsAccessDirectoryProvider(host: string): DirectoryProvider {
  return {
    id: 'folder',
    kind: 'folder',
    open: () => pickDirectoryHandle().then((handle) => (handle ? createFsAccessDirectorySource(handle, host) : null)),
  };
}
