import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export async function makeTempWorkspace(prefix = "builderforce-workspace-"): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

/** A real work tree so strict listings can consult Git. Keep user excludes out of the fixture. */
export async function initWorkspaceGit(root: string): Promise<void> {
  execFileSync("git", ["init", "--quiet", "--template="], { cwd: root, windowsHide: true });
  const info = path.join(root, ".git", "info");
  await fs.mkdir(info, { recursive: true });
  await fs.writeFile(path.join(info, "exclude"), "!*\n/ignored-by-git.ts\n");
  await fs.writeFile(path.join(root, "ignored-by-git.ts"), "private");
}

export async function writeWorkspaceFile(params: {
  dir: string;
  name: string;
  content: string;
}): Promise<string> {
  const filePath = path.join(params.dir, params.name);
  await fs.writeFile(filePath, params.content, "utf-8");
  return filePath;
}
