import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runCommandWithTimeoutMock = vi.hoisted(() => vi.fn());

vi.mock("../process/exec.js", () => ({
  runCommandWithTimeout: (...args: unknown[]) => runCommandWithTimeoutMock(...args),
}));

import { inspectPortUsage } from "./ports-inspect.js";

const originalPlatform = process.platform;

function setPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform, configurable: true });
}

/** Answers each command by the first output whose key appears in its argv. */
function answerCommands(outputs: Record<string, string>) {
  runCommandWithTimeoutMock.mockImplementation(async (argv: string[]) => {
    const key = Object.keys(outputs).find((part) => argv.some((arg) => arg.includes(part)));
    return key ? { stdout: outputs[key], stderr: "", code: 0 } : { stdout: "", stderr: "", code: 1 };
  });
}

describe("inspectPortUsage process details", () => {
  beforeEach(() => {
    runCommandWithTimeoutMock.mockReset();
  });

  afterEach(() => {
    setPlatform(originalPlatform);
  });

  it("regression: reads image name and command line on Windows", async () => {
    setPlatform("win32");
    answerCommands({
      netstat: "  TCP    127.0.0.1:18789    0.0.0.0:0    LISTENING    42\r\n",
      tasklist: "\r\nImage Name:   node.exe\r\nPID:          42\r\n",
      wmic: "\r\n\r\nCommandLine=node gateway.js --port=18789\r\n",
    });
    const usage = await inspectPortUsage(18789);
    expect(usage.listeners).toEqual([
      {
        pid: 42,
        address: "127.0.0.1:18789",
        command: "node.exe",
        commandLine: "node gateway.js --port=18789",
      },
    ]);
  });

  it("regression: reads command line and user on Unix", async () => {
    setPlatform("linux");
    answerCommands({
      "-iTCP": "p42\ncnode\nnTCP 127.0.0.1:18789 (LISTEN)\n",
      "command=": "node gateway.js\n",
      "user=": "ada\n",
    });
    const usage = await inspectPortUsage(18789);
    expect(usage.listeners[0]).toMatchObject({
      pid: 42,
      command: "node",
      commandLine: "node gateway.js",
      user: "ada",
    });
  });
});
