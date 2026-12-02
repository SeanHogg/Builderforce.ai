/**
 * The run-end tail: verify -> record the verdict -> commit memory, in that order, for every host.
 */

import { describe, expect, it } from "vitest";
import { runEndTail } from "../../src/policy/verify/runEndTail.js";
import type { InRunVerifyOutcome } from "../../src/policy/verify/inRunVerify.js";

const passed: InRunVerifyOutcome = {
  surface: "durable", kind: "ran", reason: "verify_passed", commands: ["branch-ci"],
  failedCommands: [], mayFinish: true, note: "Branch CI passed.",
};
const failed: InRunVerifyOutcome = {
  surface: "sandbox", kind: "ran", reason: "verify_failed", commands: ["npm run test"],
  failedCommands: ["npm run test"], mayFinish: false, note: "A check failed.",
};

describe("runEndTail", () => {
  it("regression: runs verify, then records the verdict, then commits memory with the verdict note", async () => {
    const calls: string[] = [];
    let note: string | undefined;
    const result = await runEndTail({
      verify: async () => { calls.push("verify"); return passed; },
      recordEvents: async (o) => { calls.push(`record:${o.kind}`); },
      commitMemory: async (n) => { calls.push("commit"); note = n; },
    });
    expect(calls).toEqual(["verify", "record:ran", "commit"]);
    expect(note).toBe("verify ran: branch-ci");
    expect(result).toBe(passed);
  });

  it("regression: memory is still committed when verify reports a failure (mayFinish false)", async () => {
    const calls: string[] = [];
    let note: string | undefined;
    await runEndTail({
      verify: () => failed,
      recordEvents: () => { calls.push("record"); },
      commitMemory: (n) => { calls.push("commit"); note = n; },
    });
    expect(calls).toEqual(["record", "commit"]);
    expect(note).toBe("verify ran: npm run test — 1 failed");
  });

  it("regression: with no verification (a cancelled run) nothing is recorded and memory is committed with no note", async () => {
    const calls: string[] = [];
    let note: string | undefined = "unset";
    const result = await runEndTail({
      verify: () => undefined,
      recordEvents: () => { calls.push("record"); },
      commitMemory: (n) => { calls.push("commit"); note = n; },
    });
    expect(calls).toEqual(["commit"]);
    expect(note).toBeUndefined();
    expect(result).toBeUndefined();
  });

  it("regression: an error a port throws reaches the caller and later steps do not run", async () => {
    const calls: string[] = [];
    await expect(runEndTail({
      verify: () => passed,
      recordEvents: () => { throw new Error("timeline down"); },
      commitMemory: () => { calls.push("commit"); },
    })).rejects.toThrow("timeline down");
    expect(calls).toEqual([]);
  });

  it("awaits an asynchronous record before it commits", async () => {
    const calls: string[] = [];
    await runEndTail({
      verify: () => passed,
      recordEvents: async () => { await Promise.resolve(); await Promise.resolve(); calls.push("record-done"); },
      commitMemory: () => { calls.push("commit"); },
    });
    expect(calls).toEqual(["record-done", "commit"]);
  });
});
