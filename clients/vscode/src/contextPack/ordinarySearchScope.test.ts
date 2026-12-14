import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it, vi } from "vitest";
import { preSearchOnce, whereDefinedOnce } from "./preSearchSource";

const observed = vi.hoisted(() => ({ searches: [] as Array<{ command: string; args: readonly string[] }> }));
vi.mock("node:child_process", async original => {
  const childProcess = await original<typeof import("node:child_process")>();
  return { ...childProcess, spawn(command: string, args: string[], options: import("node:child_process").SpawnOptions) {
    if (args.includes("grep") || args.includes("--regexp")) observed.searches.push({ command, args });
    return childProcess.spawn(command, args, options);
  } };
});

it("regression: ordinary chat entry points search only Git-tracked names and do not recursively query an unscanned tree", async () => {
  const root = await mkdtemp(join(tmpdir(), "bf-cold-chat-"));
  const git = promisify(execFile);
  try {
    await mkdir(join(root, "untracked"));
    await writeFile(join(root, "untracked", "local.ts"), "export function trackedCandidate() {}\nexport function untrackedOnly() {}\n");
    expect(await whereDefinedOnce(root, "where is untrackedOnly defined?", 10_000)).toBeUndefined();
    await git("git", ["init", "--quiet"], { cwd: root });
    await writeFile(join(root, "tracked.ts"), "export function trackedCandidate() {}\n");
    await git("git", ["add", "--", "tracked.ts"], { cwd: root });
    const hits = await preSearchOnce(root, "why does trackedCandidate fail?", 10_000);
    expect(hits).toContain("defined at tracked.ts:1");
    expect(hits).not.toContain("untracked/local.ts");
    expect(await whereDefinedOnce(root, "where is trackedCandidate defined?", 10_000)).toContain("tracked.ts:1");
    expect(observed.searches.length).toBeGreaterThanOrEqual(3);
    for (const { command, args } of observed.searches) {
      expect(command).toBe("git");
      expect(args).toContain("grep.fallbackToNoIndex=false");
      expect(args).not.toContain("--no-index");
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);
