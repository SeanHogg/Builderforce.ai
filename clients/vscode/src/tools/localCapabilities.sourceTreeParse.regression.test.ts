import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { compareSource } from "@builderforce/agent-tools";
import { buildLocalCapabilityProvider } from "./localCapabilities";

it.each([
  ["a.rs", "fn f(xs: &[i32]) { for x in xs { db.query(x); } }"],
  ["a.py", "def f(xs):\n    for x in xs:\n        db.execute(x)"],
])("regression: the editor's provider carries the tree parser the performance checks read %s with", async (path, source) => {
  const { sourceTreeParse } = buildLocalCapabilityProvider(tmpdir());
  expect(await compareSource(source, undefined, path, "auto", sourceTreeParse))
    .toMatchObject({ status: "review", findings: [{ rule: "query-in-loop" }] });
}, 30000);
