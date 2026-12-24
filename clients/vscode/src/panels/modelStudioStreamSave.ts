/**
 * The Model Studio's STREAMED save on the extension host: a large artifact the webview verifies
 * while it downloads arrives here in chunks (`modelStudio.saveFileOpen` → `saveFileChunk`… →
 * `saveFileClose`), so a multi-GB model is never one base64 message nor one buffer.
 *
 * Every chunk goes to a part file (`<file>.part-<pid>-<nonce>`, the store's ONE part-file
 * convention). A LOCAL target's part file sits beside it and a clean close renames it over the
 * target (through THE blocked-rename retry, `renameWithRetry`: a scanner holding the fresh file on
 * Windows is waited out). Any other target (a remote workspace's `vscode-remote:` folder, a virtual
 * file system) cannot be appended to from here, so its part file is in the Studio's OWN temp
 * subfolder ({@link MODEL_STUDIO_TEMP_DIR}, created on open) and a clean close hands it to the
 * target's `commit` (the panel copies it through `vscode.workspace.fs`); the temp file is removed
 * either way. An abort — the webview's verifier failed, or the download dropped — removes the part
 * file, so a file that did not match its digest is never left on disk.
 *
 * Opening a save first sweeps the orphaned part files a crashed save of ours left for the same
 * name — ONLY the pid-owned `<name>.part-<pid>-<nonce>` form, never a plain `<name>.part`: beside a
 * local target that is another program's download in progress (a browser's, in Downloads), and this
 * module never wrote the plain form anywhere. A failed sweep is reported and never fails the save.
 *
 * Disposing the panel aborts every open session ({@link StreamSaveSessions.abortAll}) and closes
 * the sessions for good: a save dialog that resolves after that opens nothing, and a part file
 * opened while the panel closed is removed at once. A failed close or removal during the abort is
 * reported, never dropped.
 *
 * No `vscode` import: the panel resolves the save dialog and hands this the target.
 */
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { partFileOf, renameWithRetry, sweepOrphanParts, type RenameRetry } from "@builderforce/agent-tools/node-bfi-host";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";

/** The Studio's own subfolder of the OS temp folder, where a `copy` target's part files are written: never the shared temp root. */
const MODEL_STUDIO_TEMP_DIR = path.join(tmpdir(), "builderforce-model-studio");

/** Where one streamed save lands. */
export type StreamSaveTarget =
  /** A file on this host's disk: its part file sits beside it, and a clean close renames it over it. */
  | { kind: "local"; path: string }
  /** Anything else: a part file under the Studio's temp subfolder, handed to `commit` on a clean close (then removed). */
  | { kind: "copy"; name: string; commit(partPath: string): Promise<void> };

export interface StreamSaveSessions {
  /**
   * Start a save to `target` (a bare path is a local file); the session id the chunks and the
   * close name. Refused once {@link abortAll} ran.
   */
  open(target: string | StreamSaveTarget): Promise<string>;
  /** Append one chunk (in arrival order). */
  write(sessionId: string, bytes: Uint8Array): Promise<void>;
  /** Finish: `abort` removes the part file (a session already gone answers false); otherwise it is committed to the target. */
  close(sessionId: string, abort: boolean): Promise<boolean>;
  /** Whether `sessionId` is still open (not closed, aborted or unknown). */
  isOpen(sessionId: string): boolean;
  /** Whether {@link abortAll} ran: every new session is refused. */
  isClosed(): boolean;
  /** Abort every open session and refuse new ones (the panel closed). Each failure is reported. */
  abortAll(): Promise<void>;
}

export interface StreamSaveOptions {
  /** Where an abort's failure is reported; default the host log. */
  report?(line: string): void;
  /** The folder a `copy` target's part file is written in (created on open); default {@link MODEL_STUDIO_TEMP_DIR}. */
  tmpDir?: string;
  /** The error a refused `open` throws (localized by the panel). */
  closedMessage?: string;
  /** The local commit's blocked-rename retry (default: win32 only, the shared backoff); injectable for tests. */
  renameRetry?: RenameRetry;
}

interface Session {
  target: StreamSaveTarget;
  part: string;
  file: fs.FileHandle;
  /** Chunks append in order: each waits on the one before. */
  tail: Promise<void>;
}

/** The file whose part files `target` writes: the local file itself, else its base name under `tmpDir`. */
const partBaseOf = (target: StreamSaveTarget, tmpDir: string): string =>
  target.kind === "local" ? target.path : path.join(tmpDir, path.basename(target.name) || "download");

export function createStreamSaveSessions(options: StreamSaveOptions = {}): StreamSaveSessions {
  const sessions = new Map<string, Session>();
  const report = options.report ?? hostLog;
  const tmp = options.tmpDir ?? MODEL_STUDIO_TEMP_DIR;
  const closedMessage = options.closedMessage ?? "the save was cancelled: the panel closed";
  let disposed = false;

  const sessionOf = (sessionId: string): Session => {
    const session = sessions.get(sessionId);
    if (!session) throw new Error(`no open save ${sessionId}`);
    return session;
  };

  const commit = async (session: Session): Promise<void> => {
    if (session.target.kind === "local") await renameWithRetry(session.part, session.target.path, options.renameRetry);
    else await session.target.commit(session.part);
  };

  const finish = async (sessionId: string, abort: boolean): Promise<boolean> => {
    // An abort is idempotent: a session that already closed (a failed commit) answers false, so its real error stands.
    if (!sessions.has(sessionId) && abort) return false;
    const session = sessionOf(sessionId);
    sessions.delete(sessionId);
    try {
      // The handle is closed even when a write failed; that failure then fails the save.
      const written = await session.tail.then(() => undefined, (error: unknown) => ({ error }));
      await session.file.close();
      if (abort) return false;
      if (written) throw written.error;
      await commit(session);
      return true;
    } finally {
      // Renamed: nothing there. Copied, aborted or failed: the part file goes.
      await fs.rm(session.part, { force: true });
    }
  };

  return {
    async open(opened) {
      if (disposed) throw new Error(closedMessage);
      const target: StreamSaveTarget = typeof opened === "string" ? { kind: "local", path: opened } : opened;
      const base = partBaseOf(target, tmp);
      if (target.kind === "copy") await fs.mkdir(tmp, { recursive: true });
      // Only the pid-owned `<name>.part-<pid>-<nonce>` a crashed save of ours left; a plain `<name>.part`
      // belongs to another program (a browser's download). A failed sweep is reported; the save goes on.
      await sweepOrphanParts(base, { includeLegacy: false })
        .catch((error: unknown) => report(`[model-studio] sweeping orphaned part files of ${base} failed: ${messageOf(error)}`));
      const part = partFileOf(base);
      const file = await fs.open(part, "wx");
      // The panel closed while the part file opened: nothing will ever close this session.
      if (disposed) {
        await file.close().finally(() => fs.rm(part, { force: true }));
        throw new Error(closedMessage);
      }
      const sessionId = randomUUID();
      sessions.set(sessionId, { target, part, file, tail: Promise.resolve() });
      return sessionId;
    },
    write(sessionId, bytes) {
      const session = sessionOf(sessionId);
      const next = session.tail.then(async () => { await session.file.write(bytes); });
      session.tail = next;
      return next;
    },
    close: finish,
    isOpen: (sessionId) => sessions.has(sessionId),
    isClosed: () => disposed,
    async abortAll() {
      disposed = true;
      const ids = [...sessions.keys()];
      const settled = await Promise.allSettled(ids.map((sessionId) => finish(sessionId, true)));
      settled.forEach((outcome, i) => {
        if (outcome.status === "rejected") report(`[model-studio] discarding the save ${ids[i]} failed: ${messageOf(outcome.reason)}`);
      });
    },
  };
}
