import { promises as fs } from "node:fs";
import * as path from "node:path";
import { isIndexedDirName, isMarkedSkipDir } from "@builderforce/code/walk";
import { isSymbolIndexable } from "@builderforce/code/parse";
import { gitIgnoredMatcher } from "./node-git-ignore.js";

/** Enumerate in breadth-first order so a capped index always contains the shallowest sources. */
export async function walkSymbolFiles(root: string, skipDirs: ReadonlySet<string>, maxFiles: number, markedDirectories: Set<string>): Promise<{ paths: string[]; truncated: boolean }> {
  const isIgnored = await gitIgnoredMatcher(root);
  const toRel = (abs: string) => path.relative(root, abs).split(path.sep).join("/");
  const out: string[] = [];
  markedDirectories.clear();
  const queue: string[] = [root];
  while (queue.length > 0) {
    const dir = queue.shift()!;
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    const names = entries.map(entry => entry.name);
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!isIndexedDirName(entry.name, skipDirs) || isIgnored(toRel(abs))) continue;
        if (isMarkedSkipDir(entry.name, names)) {
          markedDirectories.add(toRel(abs));
          continue;
        }
        queue.push(abs);
      } else if (entry.isFile() && isSymbolIndexable(entry.name)) {
        const rel = toRel(abs);
        if (isIgnored(rel)) continue;
        if (out.length >= maxFiles) return { paths: out, truncated: true };
        out.push(rel);
      }
    }
  }
  return { paths: out, truncated: false };
}
