import { isIndexedDirName, isMarkedSkipDir } from "@builderforce/code/walk";
import { isSymbolIndexable } from "@builderforce/code/parse";

interface WalkEntry { name: string; isDirectory(): boolean; isFile(): boolean }
interface WalkPort {
  readDirectory(dir: string): Promise<readonly WalkEntry[]>;
  isIgnored(rel: string): boolean;
}

/** Enumerate in breadth-first order so a capped index always contains the shallowest sources. */
export async function walkSymbolFiles(port: WalkPort, skipDirs: ReadonlySet<string>, maxFiles: number, markedDirectories: Set<string>): Promise<{ paths: string[]; truncated: boolean }> {
  const out: string[] = [];
  markedDirectories.clear();
  const queue = [""];
  // Read by position, never `shift()`: `maxFiles` caps files, not queued folders, and past ~16,000 entries each shift moves the whole array.
  for (let next = 0; next < queue.length; next++) {
    const dir = queue[next]!;
    let entries: readonly WalkEntry[];
    try {
      entries = await port.readDirectory(dir);
    } catch {
      continue;
    }
    const names = entries.map(entry => entry.name);
    for (const entry of entries) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!isIndexedDirName(entry.name, skipDirs) || port.isIgnored(rel)) continue;
        if (isMarkedSkipDir(entry.name, names)) {
          markedDirectories.add(rel);
          continue;
        }
        queue.push(rel);
      } else if (entry.isFile() && isSymbolIndexable(entry.name)) {
        if (port.isIgnored(rel)) continue;
        if (out.length >= maxFiles) return { paths: out, truncated: true };
        out.push(rel);
      }
    }
  }
  return { paths: out, truncated: false };
}
