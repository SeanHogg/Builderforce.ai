import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { askUserBlock } from "@builderforce/agent-loop";
import { benchRun } from "./benchRun.test-util.js";
import { writeRecord } from "./benchSuiteRunner.js";
import { main } from "./cli.js";
import { ports } from "./cli.test-util.js";

async function record(promptId: string, turns: number[], outcomeText = "--verbose") {
  const out = mkdtempSync(join(tmpdir(), "bench-accept-"));
  try {
    const log: string[] = [];
    const { p, staged } = ports(out, () => turns.forEach((code, i) => {
      const run = benchRun({ surface: "vscode", promptId, modelTurns: { code }, outcomeText });
      writeRecord(out, "vscode", promptId, i, { run, drift: [] });
    }), 0, { log: line => log.push(line) });
    const status = await main(["--mode", "record", "--model", "m", "--surface", "vscode",
      "--prompt", promptId, "--runs", String(turns.length), "--out", out], p);
    return { status, promoted: staged[0]!.promoted, log: log.join("\n") };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

it("protects the cassette even when the baseline already knows about the failed repeat", async () => {
  const result = await record("plan-only", [2, 3]);
  expect(result.status).toBe(1);
  expect(result.promoted).toEqual([]);
  expect(result.log).toContain("3 model turns, at most 2 expected");
});

it("keeps the previous edit recording if verification or the required tool is missing", async () => {
  const result = await record("single-edit", [2]);
  expect(result.promoted).toEqual([]);
  expect(result.log).toContain("verify 'node verify.mjs' did not pass");
  expect(result.log).toContain("tool 'edit_file' was not used");
});

it("promotes a task at the exact turn limit only when the required answer is present", async () => {
  expect((await record("plan-only", [2], "missing flag")).promoted).toEqual([]);
  expect((await record("plan-only", [2])).promoted).toEqual(["plan-only/canonical"]);
});

it("does not mistake the required text in a pending question for an answer", async () => {
  const question = askUserBlock({
    question: "How should I add --verbose?",
    options: [{ label: "CLI" }, { label: "Config" }],
  });
  expect(question).toBeTruthy();
  const result = await record("plan-only", [1], question!);
  expect(result.status).toBe(1);
  expect(result.promoted).toEqual([]);
  expect(result.log).toContain("awaiting user input");
});
