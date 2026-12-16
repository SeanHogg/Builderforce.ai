import { describe, expect, it } from "vitest";
import { benchPrompt } from "./benchRun.test-util.js";
import { SUITE_DIR } from "./benchSuiteRunner.js";
import { fixtureDir, loadSuite, promptProblems, runsOn } from "./suite.js";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

describe("loadSuite", () => {
  it("loads the eight seed prompts of spec §5, each with an existing fixture", () => {
    const prompts = loadSuite(SUITE_DIR);
    expect(prompts.map((p) => p.id)).toEqual(["greeting", "memory-recall", "multi-edit-test", "plan-only", "read-only", "single-edit", "spawn-child", "stop-midrun"]);
    for (const p of prompts) expect(existsSync(fixtureDir(SUITE_DIR, p))).toBe(true);
  });

  it("holds the deterministic-first prompts to 0 model turns and the read-only prompt to the conformance task", () => {
    const byId = new Map(loadSuite(SUITE_DIR).map((p) => [p.id, p]));
    expect(byId.get("greeting")?.expect).toEqual({ answeredBy: "prefetch", maxModelTurns: 0 });
    expect(byId.get("memory-recall")?.expect).toEqual({ answeredBy: "memory", maxModelTurns: 0 });
    expect(byId.get("read-only")?.prompt).toBe("List the files, then say hello.");
  });
});

describe("promptProblems", () => {
  it("accepts a well-formed prompt", () => {
    expect(promptProblems(benchPrompt())).toEqual([]);
  });

  it("names each malformed field", () => {
    expect(promptProblems({ id: "Bad Id", prompt: "", fixture: "", surfaces: 3, accept: { tools: "x" }, expect: { answeredBy: "model", maxModelTurns: -1 } }))
      .toHaveLength(7);
    expect(promptProblems(null)).toEqual(["not an object"]);
  });

  it("accepts a stop with either threshold and refuses an empty or fractional one", () => {
    expect(promptProblems(benchPrompt({ stop: { afterToolCalls: 1 } }))).toEqual([]);
    expect(promptProblems(benchPrompt({ stop: { afterModelTurns: 2, afterToolCalls: 1 } }))).toEqual([]);
    expect(promptProblems(benchPrompt({ stop: {} }))).toHaveLength(1);
    expect(promptProblems(benchPrompt({ stop: { afterModelTurns: 1.5 } }))).toHaveLength(1);
  });

  it("accepts seeded memory of { key, text } and refuses an empty entry", () => {
    expect(promptProblems(benchPrompt({ memory: [{ key: "k", text: "t" }] }))).toEqual([]);
    expect(promptProblems(benchPrompt({ memory: [{ key: "", text: "t" }] }))).toHaveLength(1);
    expect(promptProblems({ ...benchPrompt(), memory: "x" })).toHaveLength(1);
  });

  it("regression: memory-recall's fact is seeded memory, not a fixture file", () => {
    const recall = loadSuite(SUITE_DIR).find((p) => p.id === "memory-recall")!;
    expect(recall.memory?.some((m) => m.text.includes("release/next"))).toBe(true);
    expect(readFileSync(join(fixtureDir(SUITE_DIR, recall), "README.md"), "utf8")).not.toMatch(/release\/next/);
  });

  it("gives the stop-midrun prompt a Stop and no other prompt one", () => {
    const stops = loadSuite(SUITE_DIR).filter((p) => p.stop).map((p) => [p.id, p.stop]);
    expect(stops).toEqual([["stop-midrun", { afterToolCalls: 1 }]]);
  });
});

describe("runsOn", () => {
  it("is every surface for \"all\", else the listed ones", () => {
    expect(runsOn(benchPrompt(), "rovr")).toBe(true);
    expect(runsOn(benchPrompt({ surfaces: ["cloud"] }), "rovr")).toBe(false);
  });
});
