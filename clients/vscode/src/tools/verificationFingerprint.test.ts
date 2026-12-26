import { expect, it, vi } from "vitest";
import { createLocalShell } from "./localShell";
import { invalidateRunCache } from "./localShellCache";
import { runGit } from "@builderforce/agent-tools/node-git-history";
import { spawnCommand } from "./processTree";
import { EventEmitter } from "node:events";

const workspace = vi.hoisted(() => ({ version: 1 }));
vi.mock("@builderforce/agent-tools/node-git-history", () => ({
  runGit: vi.fn(async (dir: string, args: string[]) => ({
    stdout: args.includes("rev-parse") ? dir : "# branch.oid " + workspace.version,
  })),
}));
vi.mock("./processTree", () => ({
  spawnCommand: vi.fn(() => {
    const child = new EventEmitter();
    queueMicrotask(() => child.emit("close", 0));
    return child;
  }),
}));

it("regression: after an edit, the verification command reruns with one before and one after fingerprint", async () => {
  const owner = 7935;
  const shell = createLocalShell(process.cwd(), { jobOwner: owner });
  try {
    expect((await shell.run("npm test")).ok).toBe(true);
    workspace.version++;
    vi.mocked(runGit).mockClear();
    const result = await shell.run("npm test");
    expect(result.ok).toBe(true);
    expect(result.cached).toBeUndefined();
    expect(spawnCommand).toHaveBeenCalledTimes(2);
    expect(runGit).toHaveBeenCalledTimes(4);
    expect((await shell.run("npm test")).cached).toBe(true);
    expect(spawnCommand).toHaveBeenCalledTimes(2);
  } finally {
    invalidateRunCache(owner);
  }
});
