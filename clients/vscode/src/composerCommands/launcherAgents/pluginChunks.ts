/**
 * The sibling modules of the launcher's `agents` plugin, as esbuild split them (`scripts/launcherAgentsBuild.mjs`). No `vscode`
 * import: the browser acceptance (`qa-e2e/tests/webcontainer-workforce.spec.ts`) serves the shipped bundle through it too.
 */
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import * as path from "node:path";

/** Resolve only hash-named chunks from the shipped manifest, never request paths. */
export function pluginChunks(directory: string) {
  const file = path.join(directory, "agents.json");
  const chunks = new Map<string, () => Promise<string>>();
  if (!existsSync(file)) return chunks; // Older single-file builds.
  const { chunks: names } = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(names)) throw new Error("Invalid agents module manifest");
  for (const name of names) {
    if (typeof name !== "string" || !/^agents-[A-Z0-9]{8}\.js$/.test(name)) throw new Error("Invalid agents module name");
    const source = path.join(directory, name);
    chunks.set(name, () => readFile(source, "utf8"));
  }
  return chunks;
}
