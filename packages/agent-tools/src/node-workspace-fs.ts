/**
 * `@builderforce/agent-tools/node-workspace-fs` - the ONE node-disk adapter of the memory package's
 * `.builderforce/` {@link MemoryWorkspaceFs} port (`@seanhogg/builderforce-memory/workspace`). The VS Code
 * extension and the on-prem agent runtime both hand it to `upgradeWorkspace`, `readLongTermAreas` and
 * `writeLongTermAreas`, so the folder's manifest, migration and long-term files are read and written one way.
 *
 * Every path is relative to the `.builderforce/` folder (`bfDir`) and POSIX. A path that resolves outside
 * `bfDir` (a `..` climb, an absolute path elsewhere) is refused with {@link PathEscapesRootError}. `writeText`
 * and `move` create parent directories; `readText` is `null` and `list` is `[]` for what is missing; `remove` of
 * a missing path is a no-op. Any other filesystem error propagates: the caller decides how to report it.
 *
 * Node-only (its own export condition; the package root stays node-builtin-free for the Worker).
 */

import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { WorkspaceFs as MemoryWorkspaceFs } from "@seanhogg/builderforce-memory/workspace";
import { PathEscapesRootError, resolveInsideRoot } from "./node-path.js";

const isMissing = (e: unknown): boolean => {
  const code = (e as NodeJS.ErrnoException | null)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
};

/** The node-disk {@link MemoryWorkspaceFs} rooted at `bfDir` (an absolute `.builderforce/` path). */
export function nodeBuilderforceFs(bfDir: string): MemoryWorkspaceFs {
  const abs = (rel: string): string => {
    const resolved = resolveInsideRoot(bfDir, rel);
    if (resolved === null) throw new PathEscapesRootError(rel);
    return resolved;
  };

  return {
    async readText(rel) {
      try {
        return await readFile(abs(rel), "utf-8");
      } catch (e) {
        if (isMissing(e)) return null;
        throw e;
      }
    },
    async writeText(rel, text) {
      const file = abs(rel);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text, "utf-8");
    },
    async list(relDir) {
      try {
        const entries = await readdir(abs(relDir), { withFileTypes: true });
        return entries.filter((e) => e.isFile()).map((e) => e.name);
      } catch (e) {
        if (isMissing(e)) return [];
        throw e;
      }
    },
    async move(from, to) {
      const target = abs(to);
      const source = abs(from);
      await mkdir(dirname(target), { recursive: true });
      await rename(source, target);
    },
    async remove(rel) {
      await rm(abs(rel), { force: true });
    },
  };
}
