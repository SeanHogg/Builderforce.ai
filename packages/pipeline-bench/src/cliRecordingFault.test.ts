/** Record mode's clean-run rule (spec §4 Modes): any run or turn error fails the group, except a `stop` prompt's own abort. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";
import { writeRecord } from "./benchSuiteRunner.js";
import { main, recordingFault } from "./cli.js";
import { goodRun, ports } from "./cli.test-util.js";
import type { BenchTurn } from "./contract.js";
import type { BenchRecord } from "./report.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const PIN_MISMATCH = "pipeline-bench: recording is pinned to 'm' but turn stop-midrun main/1 was answered by 'other'; nothing was recorded for it";
const stopPrompt = benchPrompt({ id: "stop-midrun", stop: { afterToolCalls: 1 } });
const record = (turns: BenchTurn[], aborted?: boolean): BenchRecord => ({
  run: benchRun({ promptId: "stop-midrun", turns }), drift: [],
  ...(aborted !== undefined ? { stop: { aborted, toolCallsAtAbort: 1, requestsAfterAbort: 0 } } : {}),
});

describe("recordingFault", () => {
  it("regression: a turn error is a fault even when the run itself ended ok", () => {
    expect(recordingFault(record([{ role: "chat" }, { role: "chat", error: PIN_MISMATCH }]), benchPrompt())).toBe(PIN_MISMATCH);
  });

  it("regression: a stop prompt's own abort, in a run whose Stop fired, is not a fault", () => {
    expect(recordingFault(record([{ role: "chat" }, { role: "chat", error: "Aborted" }], true), stopPrompt)).toBeUndefined();
    expect(recordingFault(record([{ role: "chat", error: "This operation was aborted" }], true), stopPrompt)).toBeUndefined();
  });

  it("regression: an abort is a fault on a prompt without stop, or when the Stop never fired", () => {
    expect(recordingFault(record([{ role: "chat", error: "Aborted" }], true), benchPrompt())).toBe("Aborted");
    expect(recordingFault(record([{ role: "chat", error: "Aborted" }], false), stopPrompt)).toBe("Aborted");
    expect(recordingFault(record([{ role: "chat", error: "Aborted" }]), stopPrompt)).toBe("Aborted");
  });

  it("regression: an abort recorded with the name AbortError is the Stop's own abort whatever its message, and a fault without the Stop", () => {
    const platformAbort: BenchTurn = { role: "chat", error: "The user aborted a request.", errorName: "AbortError" };
    expect(recordingFault(record([{ role: "chat" }, platformAbort], true), stopPrompt)).toBeUndefined();
    expect(recordingFault(record([platformAbort], false), stopPrompt)).toBe("The user aborted a request.");
    expect(recordingFault(record([{ role: "chat", error: "The user aborted a request." }], true), stopPrompt)).toBe("The user aborted a request.");
  });

  it("regression: a pin mismatch on a stop prompt whose Stop fired is still a fault", () => {
    expect(recordingFault(record([{ role: "chat", error: PIN_MISMATCH }, { role: "chat", error: "Aborted" }], true), stopPrompt)).toBe(PIN_MISMATCH);
  });

  it("names the run's own error first", () => {
    expect(recordingFault({ run: benchRun({ error: "boom", turns: [{ role: "chat", error: PIN_MISMATCH }] }), drift: [] }, benchPrompt())).toBe("boom");
  });
});

describe("main — record mode and the Stop", () => {
  const recordWorkforce = async (promptId: string, rec: BenchRecord) => {
    const out = mkdtempSync(join(tmpdir(), "bench-cli-fault-"));
    dirs.push(out);
    const logged: string[] = [];
    const { p, staged } = ports(out, () => writeRecord(out, "workforce", promptId, 0, { ...rec, run: { ...goodRun("workforce"), ...rec.run, surface: "workforce", promptId } }), 0, { log: (line) => logged.push(line) });
    await main(["--mode", "record", "--model", "m", "--surface", "workforce", "--prompt", promptId, "--out", out], p);
    return { promoted: staged[0]!.promoted, log: logged.join("\n") };
  };

  it("regression: a stopped run of the stop prompt, whose last turn was the Stop's abort, is promoted", async () => {
    const { promoted } = await recordWorkforce("stop-midrun", record([{ role: "chat" }, { role: "chat", error: "Aborted" }], true));
    expect(promoted).toEqual(["stop-midrun/workforce"]);
  });

  it("regression: a swallowed turn error on a prompt without stop is not promoted, and is logged", async () => {
    const { promoted, log } = await recordWorkforce("read-only", record([{ role: "chat" }, { role: "chat", error: PIN_MISMATCH }]));
    expect(promoted).toEqual([]);
    expect(log).toMatch(/read-only \(workforce vocabulary\) not re-recorded: workforce \(pipeline-bench: recording is pinned/);
  });
});
