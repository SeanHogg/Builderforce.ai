import { expect, it } from "vitest";
import { isRunCancelled, RUN_CANCELLED_REASON, type RunOutcome, type RunState } from "../../src/index.js";

it("regression: a cancelled host outcome never consumes a resumable failure or a provider abort", () => {
  const stopped: RunOutcome = { kind: "failed", reason: RUN_CANCELLED_REASON, state: {} as RunState };
  expect(isRunCancelled(stopped)).toBe(true);
  expect(isRunCancelled({ ...stopped, reason: "Aborted" })).toBe(false);
  expect(isRunCancelled({ ...stopped, cause: new Error("eviction") })).toBe(false);
  expect(isRunCancelled({ kind: "finished", output: "cancelled", state: stopped.state })).toBe(false);
});
