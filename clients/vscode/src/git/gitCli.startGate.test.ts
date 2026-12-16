/**
 * DEFER-G023: `runGitRaw` (and `runGit` through it) starts its git process on a turn of the one git start gate, never in the
 * tick it was called.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const { execMock, gate } = vi.hoisted(() => {
  const releases: Array<() => void> = [];
  return {
    execMock: vi.fn(),
    gate: {
      releases,
      gitStartTurn: vi.fn(() => new Promise<void>((resolve) => releases.push(resolve))),
    },
  };
});

vi.mock("node:child_process", async (importOriginal) => ({ ...(await importOriginal<typeof import("node:child_process")>()), exec: execMock }));
vi.mock("@builderforce/agent-tools/node-git-start-gate", () => ({ gitStartTurn: gate.gitStartTurn }));

import { runGit, runGitRaw } from "./gitCli";

type Callback = (error: Error | null, out?: { stdout: string; stderr: string }) => void;
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  vi.clearAllMocks();
  gate.releases.length = 0;
  execMock.mockImplementation((_cmd: string, _opts: unknown, cb: Callback) => cb(null, { stdout: " main \n", stderr: "" }));
});

describe("gitCli: the git start gate", () => {
  it("regression: runGitRaw waits for its gate turn before exec", async () => {
    const out = runGitRaw("/repo", "rev-parse --abbrev-ref HEAD");
    await settle();
    expect(gate.gitStartTurn).toHaveBeenCalledTimes(1);
    expect(execMock).not.toHaveBeenCalled();

    gate.releases.shift()!();
    await expect(out).resolves.toBe(" main \n");
    expect(execMock).toHaveBeenCalledTimes(1);
    expect(String(execMock.mock.calls[0]![0])).toContain("git --no-optional-locks -c core.quotepath=false rev-parse --abbrev-ref HEAD");
  });

  it("regression: runGit takes one gate turn per call", async () => {
    const out = runGit("/repo", "status");
    await settle();
    expect(execMock).not.toHaveBeenCalled();
    gate.releases.shift()!();
    await expect(out).resolves.toBe("main");
    expect(gate.gitStartTurn).toHaveBeenCalledTimes(1);
  });
});
