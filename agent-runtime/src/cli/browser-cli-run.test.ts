import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({ log: vi.fn(), error: vi.fn(), exit: vi.fn() }));

vi.mock("../runtime.js", () => ({ defaultRuntime: runtime }));

const { runBrowserCommand } = await import("./browser-cli-run.js");

describe("runBrowserCommand", () => {
  beforeEach(() => {
    runtime.error.mockClear();
    runtime.exit.mockClear();
  });

  it("runs the action without touching the exit code", async () => {
    const action = vi.fn(async () => {});
    await runBrowserCommand(action);
    expect(action).toHaveBeenCalledTimes(1);
    expect(runtime.exit).not.toHaveBeenCalled();
  });

  it("prints a failure and exits with code 1", async () => {
    await runBrowserCommand(async () => {
      throw new Error("no browser");
    });
    expect(runtime.error).toHaveBeenCalledWith(expect.stringContaining("Error: no browser"));
    expect(runtime.exit).toHaveBeenCalledWith(1);
  });
});
