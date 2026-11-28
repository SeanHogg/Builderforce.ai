/**
 * `WatchPort` — THE change feed of a workspace root (platform duplication audit §2.5.6).
 * A host fills it once (VS Code from its `FileSystemWatcher`, Node from `fs.watch` —
 * `node-watch-port.ts`), and every index over the root consumes it: the definition index
 * marks the reported files dirty, the code index drops its warm snapshot. Pure: no host API.
 */

import { toPosixPath } from "@seanhogg/builderforce-code/walk";

export interface WatchPort {
  /**
   * Call `onChange` with the absolute paths that changed under `root`, until the returned
   * function is called. Paths are under the `root` the caller passed (re-based when the host
   * watches the root through a link). A change that cannot be named is reported as `root`
   * itself — the subscriber must treat that as "anything may have changed". Throws when the
   * host cannot watch `root` — a caller then falls back to its own staleness check.
   * `onLost` is called when the host drops this subscription (its watcher died and could not be
   * re-created): the caller then re-subscribes on its next use.
   */
  subscribe(root: string, onChange: (absPaths: string[]) => void, onLost?: () => void, options?: { workspaceNotes?: boolean }): () => void;
}

/** Exclude generated runtime state. The note corpus also listens to authored notes there. */
export function isIndexStatePath(root: string, abs: string, workspaceNotes = false): boolean {
  const norm = (p: string): string => toPosixPath(p).replace(/\/+$/, "");
  const prefix = `${norm(root)}/.builderforce`;
  const target = norm(abs);
  const fold = (s: string): string => (/^[a-z]:/i.test(s) ? s.toLowerCase() : s);
  const [head, path] = [fold(prefix), fold(target)];
  if (workspaceNotes && (path === `${head}/memory` || path.startsWith(`${head}/memory/`)
    || path === fold(`${head}/MEMORY.md`) || path === `${head}/memory.md`)) return false;
  return path === head || path.startsWith(`${head}/`);
}
