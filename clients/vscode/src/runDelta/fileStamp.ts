/** A change key for a set of files: the sorted paths with each file's mtime and size (`gone` when it cannot be stat'ed). */

import * as fs from "node:fs/promises";
import * as path from "node:path";

export async function stampOf(root: string, paths: readonly string[]): Promise<string> {
  const parts = await Promise.all([...paths].sort().map(async (p) => {
    try {
      const st = await fs.stat(path.resolve(root, p));
      return `${p}:${st.mtimeMs}:${st.size}`;
    } catch {
      return `${p}:gone`; // a deleted file is a state of its own, not an error
    }
  }));
  return parts.join("|");
}
