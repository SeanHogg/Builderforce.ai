/**
 * The Model Studio's FOLDER save on the extension host (`StudioFiles.openSaveFolder`): for an
 * export with several large files (a sharded GGUF, a safetensors set) the person picks ONE
 * folder (`modelStudio.saveFolderOpen`), then every file of the manifest is streamed into it
 * (`modelStudio.saveFolderFile { folderId, path }` → a session of {@link StreamSaveSessions}, fed by
 * the same `saveFileChunk` / `saveFileClose` frames as a single-file save).
 *
 * Each `path` is a manifest path (`/`-separated); an unsafe one (`..`, a drive, a backslash — the
 * shared `isSafeArtifactPath` rule) is refused, and the subfolders it names are created. The
 * folder remembers what THIS export created — a new subfolder, a new file — so a failed export's
 * `saveFolderDiscard` removes exactly that and nothing that was there before. (A file that existed
 * is only replaced by a clean close; an aborted one is left as it was.) A completed export
 * (`saveFolderClose`) is forgotten, so closing the panel later never removes its files.
 *
 * A file that opens while its folder is discarded — or while the panel closes — keeps nothing:
 * after each step it checks the folder is still open, and if not it removes what it created and
 * aborts its session. Once the sessions are closed, no file opens at all.
 *
 * No `vscode` import: the folder is reached through a {@link SaveFolderPort} the panel binds.
 */
import { randomUUID } from "node:crypto";
import { isSafeArtifactPath } from "@builderforce/model-artifact";
import { messageOf } from "../shared/messageOf";
import type { StreamSaveSessions, StreamSaveTarget } from "./modelStudioStreamSave";

/** One chosen folder, by `/`-separated paths relative to it. */
export interface SaveFolderPort {
  exists(rel: string): Promise<boolean>;
  /** Create the folder `rel` (its parent exists). */
  mkdir(rel: string): Promise<void>;
  /** Remove `rel` — a file, or a folder and everything in it. A path already gone is not a failure. */
  remove(rel: string): Promise<void>;
  /** Where a stream session writes the file `rel`. */
  target(rel: string): StreamSaveTarget;
}

export interface SaveFolders {
  /** Remember a folder the person chose; its id. */
  add(port: SaveFolderPort): string;
  /** Open the manifest file `path` inside folder `folderId` as a stream session; its session id. */
  openFile(folderId: string, path: unknown): Promise<string>;
  /** Abort the folder's open saves, remove what this export created there, and forget the folder. */
  discard(folderId: string): Promise<void>;
  /** The export completed: forget the folder and keep everything in it. An unknown id is a no-op. */
  forget(folderId: string): void;
  /** Discard every folder still exporting (the panel closed); each failure is reported, none stops the rest. */
  discardAll(): Promise<void>;
}

export interface SaveFolderOptions {
  /** Where a removal that failed is reported. */
  report(line: string): void;
  /** The refusal of an unsafe manifest path (localized by the panel). */
  unsafePath(path: string): string;
  /** The refusal of a folder this panel does not know (localized by the panel). */
  unknownFolder(): string;
}

interface Folder {
  port: SaveFolderPort;
  /** What this export created, in creation order; never a path inside one already listed. */
  created: string[];
  sessions: Set<string>;
}

/** Whether `rel` is `root` or inside it. */
const within = (rel: string, root: string): boolean => rel === root || rel.startsWith(`${root}/`);

export function createSaveFolders(sessions: StreamSaveSessions, options: SaveFolderOptions): SaveFolders {
  const folders = new Map<string, Folder>();

  const folderOf = (folderId: string): Folder => {
    const folder = folders.get(folderId);
    if (!folder) throw new Error(options.unknownFolder());
    return folder;
  };

  /** Record `rel` as created by this export, unless a folder it already created holds it. */
  const recordCreated = (folder: Folder, rel: string): void => {
    if (!folder.created.some((root) => within(rel, root))) folder.created.push(rel);
  };

  /** Abort the open `sessionIds` and remove `rels`, deepest last-created first; each failure is reported and returned. */
  const abortAndRemove = async (port: SaveFolderPort, sessionIds: Iterable<string>, rels: readonly string[]): Promise<string[]> => {
    const failures: string[] = [];
    for (const sessionId of sessionIds) {
      if (!sessions.isOpen(sessionId)) continue;
      await sessions.close(sessionId, true).catch((error: unknown) => failures.push(`the save ${sessionId}: ${messageOf(error)}`));
    }
    // Deepest last-created first, so nothing is removed from under a removal still to come.
    for (const rel of [...rels].reverse()) {
      await port.remove(rel).catch((error: unknown) => failures.push(`${rel}: ${messageOf(error)}`));
    }
    for (const line of failures) options.report(`[model-studio] discarding a folder export: ${line}`);
    return failures;
  };

  /** Forget `folderId`, abort its open saves and remove what the export created; the reported failure lines. */
  const discardFolder = async (folderId: string): Promise<string[]> => {
    const folder = folders.get(folderId);
    if (!folder) return [];
    folders.delete(folderId);
    return abortAndRemove(folder.port, folder.sessions, folder.created);
  };

  /** A file that opened while its folder went away (or the panel closed): abort its session, remove what it created. */
  const takeBack = async (folder: Folder, made: readonly string[], sessionId: string | undefined): Promise<void> => {
    folder.created = folder.created.filter((rel) => !made.includes(rel));
    await abortAndRemove(folder.port, sessionId ? [sessionId] : [], made);
  };

  return {
    add(port) {
      const folderId = randomUUID();
      folders.set(folderId, { port, created: [], sessions: new Set() });
      return folderId;
    },

    async openFile(folderId, path) {
      const folder = folderOf(folderId);
      if (!isSafeArtifactPath(path)) throw new Error(options.unsafePath(String(path)));
      if (sessions.isClosed()) throw new Error(options.unknownFolder());
      const isLive = (): boolean => folders.get(folderId) === folder && !sessions.isClosed();
      /** What THIS call created (and its session): taken back if the folder went away meanwhile. */
      const made: string[] = [];
      let sessionId: string | undefined;
      const stillOpen = (): void => {
        if (!isLive()) throw new Error(options.unknownFolder());
      };
      const create = (rel: string): void => {
        made.push(rel);
        recordCreated(folder, rel);
      };
      try {
        const segments = path.split("/");
        for (let depth = 1; depth < segments.length; depth++) {
          const dir = segments.slice(0, depth).join("/");
          const exists = await folder.port.exists(dir);
          stillOpen();
          if (exists) continue;
          await folder.port.mkdir(dir);
          create(dir);
          stillOpen();
        }
        const exists = await folder.port.exists(path);
        stillOpen();
        if (!exists) create(path);
        sessionId = await sessions.open(folder.port.target(path));
        stillOpen();
        folder.sessions.add(sessionId);
        return sessionId;
      } catch (error) {
        if (!isLive()) await takeBack(folder, made, sessionId);
        throw error;
      }
    },

    async discard(folderId) {
      const failures = await discardFolder(folderId);
      if (failures.length > 0) throw new Error(failures.join("; "));
    },

    forget(folderId) {
      folders.delete(folderId);
    },

    async discardAll() {
      // Each folder's failures are reported by discardFolder; one failing never stops the rest.
      for (const folderId of [...folders.keys()]) await discardFolder(folderId);
    },
  };
}
