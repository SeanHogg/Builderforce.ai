import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";

vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

import { stopProcess } from "./stopProcess";

function fakeChild(pid: number | undefined = 42) {
  return { pid, kill: vi.fn(), stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() };
}

describe("stopProcess", () => {
  it("ends stdin, destroys the pipes and kills the process on POSIX", () => {
    const child = fakeChild();
    const killTree = vi.fn();
    stopProcess(child as never, { platform: "linux", killTree });
    expect(child.stdin.writableEnded).toBe(true);
    expect(child.stdout.destroyed && child.stderr.destroyed && child.stdin.destroyed).toBe(true);
    expect(child.kill).toHaveBeenCalledOnce();
    expect(killTree).not.toHaveBeenCalled();
  });

  it("kills the whole tree by pid on Windows, not just cmd.exe", () => {
    const child = fakeChild(77);
    const killTree = vi.fn(async () => undefined);
    stopProcess(child as never, { platform: "win32", killTree });
    expect(killTree).toHaveBeenCalledWith(77);
    expect(child.kill).not.toHaveBeenCalled();
  });

  it("reports a failed taskkill and still kills the child directly", async () => {
    const child = fakeChild(77);
    const log = vi.fn();
    stopProcess(child as never, { platform: "win32", killTree: async () => { throw new Error("access denied"); }, log });
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toHaveBeenCalledWith(expect.stringContaining("access denied"));
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it("falls back to kill() on Windows when the process has no pid", () => {
    const child = { ...fakeChild(), pid: undefined };
    const killTree = vi.fn(async () => undefined);
    stopProcess(child as never, { platform: "win32", killTree });
    expect(killTree).not.toHaveBeenCalled();
    expect(child.kill).toHaveBeenCalledOnce();
  });
});
