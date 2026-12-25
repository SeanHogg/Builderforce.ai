import { tmpdir } from "node:os";
import { compareSource } from "@builderforce/agent-tools";
import { expect, it } from "vitest";
import { buildNodeCapabilityProvider } from "./node-capability-provider.js";

it.each([
  ["a.rs", "fn f(xs: &[i32]) { for x in xs { db.query(x); } }"],
  ["a.py", "def f(xs):\n    for x in xs:\n        db.execute(x)"],
])("regression: the on-prem provider carries the tree parser the performance checks read %s with", async (path, source) => {
  const { sourceTreeParse } = buildNodeCapabilityProvider({ workspaceRoot: tmpdir() });
  expect(await compareSource(source, undefined, path, "auto", sourceTreeParse))
    .toMatchObject({ status: "review", findings: [{ rule: "query-in-loop" }] });
}, 30000);
