import { expect, it } from "vitest";
import { checkpointSnapshot, freshState, rememberChange } from "../../src/runState.js";
import { TEST_POLICY } from "../support/policyContext.js";

it("regression: saving does not retire either live path index or expose it to the store", () => {
  const state = freshState(TEST_POLICY);
  const write = (path: string) => {
    const raw = { name: "write_file", id: path, arguments: JSON.stringify({ path }) };
    rememberChange(state, { id: path, name: raw.name, raw, args: { path }, malformed: false }, true);
  };
  write("a.ts");
  const getter = (key: "writtenPaths" | "changedPaths") => Object.getOwnPropertyDescriptor(state, key)?.get;
  const indexes = [getter("writtenPaths"), getter("changedPaths")];
  expect(indexes).toEqual([expect.any(Function), expect.any(Function)]);
  const first = checkpointSnapshot(state);
  first.writtenPaths.push("store-only.ts");
  first.changedPaths?.pop();
  write("b.ts");
  const second = checkpointSnapshot(state);
  expect([getter("writtenPaths"), getter("changedPaths")]).toEqual(indexes);
  const restored = freshState(TEST_POLICY, JSON.parse(JSON.stringify(second)));
  expect(restored.writtenPaths).toEqual(["a.ts", "b.ts"]);
  expect(restored.changedPaths).toEqual(restored.writtenPaths);
  expect(first.writtenPaths).toEqual(["a.ts", "store-only.ts"]);
  expect(first.changedPaths).toEqual([]);
});
