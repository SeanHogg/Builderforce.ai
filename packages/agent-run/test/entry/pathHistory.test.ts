import { expect, it } from "vitest";
import { checkpointSnapshot, freshState, rememberChange } from "../../src/runState.js";
import { TEST_POLICY } from "../support/policyContext.js";

it("regression: path sets preserve delivery order, mutable host arrays and independent checkpoints", () => {
  const saved = { writtenPaths: ["a.ts"], changedPaths: ["a.ts"] };
  const state = freshState(TEST_POLICY, saved);
  function record(name: string, path: string, ok = true) {
    const raw = { id: "1", name, arguments: JSON.stringify({ path }) };
    rememberChange(state, { id: raw.id, name, args: { path }, raw, malformed: false }, ok);
  }
  record("write_file", "b.ts");
  record("write_file", "b.ts");
  record("delete_file", "a.ts");
  record("write_file", "a.ts");
  record("delete_file", "b.ts", false);
  const snapshot = checkpointSnapshot(state);
  expect(snapshot.writtenPaths).toEqual(["b.ts", "a.ts"]);
  expect(snapshot.changedPaths).toEqual(["a.ts", "b.ts"]);
  expect(saved).toEqual({ writtenPaths: ["a.ts"], changedPaths: ["a.ts"] });
  state.writtenPaths[0] = "c.ts";
  record("write_file", "b.ts");
  expect(state.writtenPaths).toEqual(["c.ts", "a.ts", "b.ts"]);
  record("write_file", "d.ts");
  state.writtenPaths = ["e.ts"];
  record("write_file", "d.ts");
  expect(JSON.parse(JSON.stringify(state)).writtenPaths).toEqual(["e.ts", "d.ts"]);
  expect(snapshot.writtenPaths).toEqual(["b.ts", "a.ts"]);
  expect(snapshot.changedPaths).toEqual(["a.ts", "b.ts"]);
});
