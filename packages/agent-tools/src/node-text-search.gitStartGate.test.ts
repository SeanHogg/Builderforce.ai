/**
 * DEFER-G023: with no ripgrep, `nativeTextSearch` runs `git grep` — a git process — so it starts on a turn of the one git start
 * gate. ripgrep is not git and starts without one.
 */

import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { spawnMock, gate } = vi.hoisted(() => {
  const releases: Array<() => void> = [];
  return {
    spawnMock: vi.fn(),
    gate: { releases, gitStartTurn: vi.fn(() => new Promise<void>((resolve) => releases.push(resolve))) },
  };
});

vi.mock("node:child_process", async (importOriginal) => ({ ...(await importOriginal<typeof import("node:child_process")>()), spawn: spawnMock }));
vi.mock("./node-git-history.js", async (importOriginal) => ({ ...(await importOriginal<typeof import("./node-git-history.js")>()), gitStartTurn: gate.gitStartTurn }));

import { nativeTextSearch } from "./node-text-search.js";

/** A child that prints nothing and exits 1 (no matches) once its listeners are attached. */
function silentChild() {
  const child = Object.assign(new EventEmitter(), { stdout: Object.assign(new EventEmitter(), { setEncoding: vi.fn() }), kill: vi.fn() });
  setImmediate(() => child.emit("close", 1));
  return child;
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  vi.clearAllMocks();
  gate.releases.length = 0;
  spawnMock.mockImplementation(() => silentChild());
});

describe("nativeTextSearch: the git start gate", () => {
  it("regression: git grep (no ripgrep) spawns only after its git start turn", async () => {
    const result = nativeTextSearch("/repo", "/repo", "needle", null);
    await settle();
    expect(gate.gitStartTurn).toHaveBeenCalledTimes(1);
    expect(spawnMock).not.toHaveBeenCalled();

    gate.releases.shift()!();
    await result;
    expect(spawnMock).toHaveBeenCalledTimes(1);
    expect(spawnMock.mock.calls[0]![0]).toBe("git");
  });

  it("regression: a run stopped while waiting for its turn starts nothing", async () => {
    const stop = new AbortController();
    const result = nativeTextSearch("/repo", "/repo", "needle", null, { signal: stop.signal });
    await settle();
    stop.abort();
    gate.releases.shift()!();
    await expect(result).resolves.toMatchObject({ ok: false });
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it("regression: ripgrep is not git and takes no git start turn", async () => {
    await nativeTextSearch("/repo", "/repo", "needle", "/bin/rg");
    expect(gate.gitStartTurn).not.toHaveBeenCalled();
    expect(spawnMock.mock.calls[0]![0]).toBe("/bin/rg");
  });
});
