import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { execSchtasks } = vi.hoisted(() => ({ execSchtasks: vi.fn() }));
vi.mock("./schtasks-exec.js", () => ({ execSchtasks }));

import { restartScheduledTask, stopScheduledTask } from "./schtasks.js";

const env = { BUILDERFORCE_AGENTS_WINDOWS_TASK_NAME: "Test Task" };
const ok = { code: 0, stdout: "", stderr: "" };
const denied = { code: 1, stdout: "", stderr: "Access is denied." };

function replyTo(replies: Record<string, { code: number; stdout: string; stderr: string }>) {
  execSchtasks.mockImplementation(async (args: string[]) => replies[args[0] ?? ""] ?? ok);
}

const taskCalls = () =>
  execSchtasks.mock.calls.map(([args]) => args as string[]).filter((args) => args[1] === "/TN");

describe("scheduled task stop / restart", () => {
  beforeEach(() => {
    execSchtasks.mockReset();
  });

  it("stop ends the task and accepts one that is not running", async () => {
    const stdout = new PassThrough();
    replyTo({ "/End": { code: 1, stdout: "", stderr: "The task is not running." } });
    await stopScheduledTask({ stdout, env });
    expect(taskCalls()).toEqual([["/End", "/TN", "Test Task"]]);
    expect(String(stdout.read())).toContain("Test Task");
  });

  it("regression: stop reports a failed end", async () => {
    replyTo({ "/End": denied });
    await expect(stopScheduledTask({ stdout: new PassThrough(), env })).rejects.toThrow(
      "schtasks end failed: Access is denied.",
    );
  });

  it("regression: restart still runs the task after a failed end", async () => {
    replyTo({ "/End": denied });
    await restartScheduledTask({ stdout: new PassThrough(), env });
    expect(taskCalls()).toEqual([
      ["/End", "/TN", "Test Task"],
      ["/Run", "/TN", "Test Task"],
    ]);
  });

  it("restart reports a failed run", async () => {
    replyTo({ "/Run": denied });
    await expect(restartScheduledTask({ stdout: new PassThrough(), env })).rejects.toThrow(
      "schtasks run failed: Access is denied.",
    );
  });
});
