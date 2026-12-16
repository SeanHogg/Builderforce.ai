/**
 * DEFER-G023: the verifier's `gitRunner` starts git through the one git start gate (`gitStartTurn`). Its ENOENT retry (a
 * remembered absolute git that has since vanished) is a second spawn, and it now takes its own turn of the gate too, instead
 * of starting in the same turn as the failed one's callback.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { execFileMock, gitStartTurn, invalidate } = vi.hoisted(() => ({
  execFileMock: vi.fn(),
  gitStartTurn: vi.fn(() => Promise.resolve()),
  invalidate: vi.fn(),
}));

vi.mock("child_process", async (importOriginal) => ({ ...(await importOriginal<typeof import("child_process")>()), execFile: execFileMock }));
vi.mock("@builderforce/agent-tools/node-git-start-gate", () => ({ gitStartTurn }));
vi.mock("../process/programSearch", () => ({
  whichOnPathCached: Object.assign(() => "C:\\gone\\git.exe", { invalidate }),
}));

import { gitRunner } from "./execRunner";

type Callback = (error: (Error & { code?: unknown }) | null, stdout: string) => void;
const platform = Object.getOwnPropertyDescriptor(process, "platform")!;

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(process, "platform", { value: "win32" });
});
afterEach(() => { Object.defineProperty(process, "platform", platform); });

describe("gitRunner: the ENOENT retry", () => {
  it("regression: the retry spawn waits for its own git start turn (two turns for two spawns)", async () => {
    const spawnedAtTurn: number[] = [];
    execFileMock.mockImplementation((_file: string, _args: string[], _opts: unknown, cb: Callback) => {
      spawnedAtTurn.push(gitStartTurn.mock.calls.length);
      if (spawnedAtTurn.length === 1) cb(Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" }), "");
      else cb(null, "ok\n");
    });

    expect(await gitRunner(["status"], { cwd: "/repo" })).toEqual({ stdout: "ok\n", exitCode: 0 });
    expect(invalidate).toHaveBeenCalledWith("git");
    expect(gitStartTurn).toHaveBeenCalledTimes(2);
    // The first spawn ran after turn 1, the retry only after turn 2 was taken.
    expect(spawnedAtTurn).toEqual([1, 2]);
  });

  it("regression: a retry whose spawn throws rejects instead of hanging", async () => {
    execFileMock
      .mockImplementationOnce((_f: string, _a: string[], _o: unknown, cb: Callback) => cb(Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" }), ""))
      .mockImplementationOnce(() => { throw new Error("spawn EPERM"); });
    await expect(gitRunner(["status"], { cwd: "/repo" })).rejects.toThrow("spawn EPERM");
  });
});
