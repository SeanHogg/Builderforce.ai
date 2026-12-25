/**
 * The tree parser behind the performance checks is the HOST's (`CapabilityProvider.sourceTreeParse`). A conditional `#` import used
 * to choose it, so a bundler that sets the `node` condition (Next's server build) pulled the Node-only parser into a browser graph.
 */
import { duplicateSyntaxPort } from "@builderforce/code/parse/node";
import { describe, expect, it } from "vitest";
import { analyzeRunEfficiencyTool } from "./analyzeRunEfficiencyTool.js";
import { compareSource } from "./sourcePerformance.js";

const sources = {
  rust: ["a.rs", "fn f(xs: &[i32]) { for x in xs { db.query(x); } }"],
  python: ["a.py", "def f(xs):\n    for x in xs:\n        db.execute(x)"],
} as const;

describe("performance checks and the host's tree parser", () => {
  it.each(Object.entries(sources))("regression: a host with no parser says %s was not analyzed, never a pass", async (language, [path, source]) => {
    const result = await compareSource(source, undefined, path);
    expect(result).toMatchObject({ language, status: "unmeasured", findings: [], reason: `Not analyzed. This host has no parser for ${language}` });
    // An unchanged file is not a pass either: nothing was read.
    expect(await compareSource(source, source, path)).toMatchObject({ status: "unmeasured" });
  });

  it("regression: JS, TS and SQL need no host parser", async () => {
    expect(await compareSource("ids.map(id => rows.includes(id))", undefined, "a.ts")).toMatchObject({ status: "review" });
    expect(await compareSource("SELECT id FROM users", undefined, "a.sql")).toMatchObject({ status: "pass" });
  });

  it.each(Object.entries(sources))("regression: analyze_run_efficiency reads %s through the parser its host binds", async (language, [path, source]) => {
    const run = (caps: object) => analyzeRunEfficiencyTool.execute({ performance: { path, source } },
      { caps: { capabilities: new Set(["static-check"]), ...caps }, runEfficiency: { analyze: () => undefined } } as never);
    expect((await run({ sourceTreeParse: duplicateSyntaxPort() })).data)
      .toMatchObject({ ok: false, language, status: "review", findings: [{ rule: "query-in-loop" }] });
    expect((await run({})).data).toMatchObject({ ok: false, language, status: "unmeasured" });
  }, 30000);
});
