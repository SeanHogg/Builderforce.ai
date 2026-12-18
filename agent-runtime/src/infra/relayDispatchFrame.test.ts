/** Every host dispatch frame (the shared `HOST_DISPATCH_FRAME_TYPES`) is read alike into the engine dispatch. */
import { HOST_DISPATCH_FRAME_TYPES } from "@builderforce/agent-tools";
import { describe, expect, it, vi } from "vitest";

vi.mock("../logger.js", () => ({ logWarn: vi.fn() }));

import { readRelayDispatchFrame } from "./relayDispatchFrame.js";

const payload = JSON.stringify({ model: "vendor/m", modelStrict: true, sampling: { temperature: 0.4 }, directives: "Be brief." });
const frame = (type: string) => ({
  type, executionId: 9, taskId: 4, task: { title: " Fix it ", description: "" }, payload, agentLabel: "Ada",
  repo: { repoId: "r1", defaultBranch: "main" }, artifacts: { skills: ["s"] },
});

describe("readRelayDispatchFrame", () => {
  it.each([...HOST_DISPATCH_FRAME_TYPES])("regression: a %s frame carries the server's decision to the engine dispatch", (type) => {
    expect(readRelayDispatchFrame(type, frame(type))).toEqual({
      sourceType: type, title: "Fix it", description: undefined, executionId: 9, taskId: 4,
      artifacts: { skills: ["s"], personas: undefined, content: undefined }, engine: expect.any(String),
      model: "vendor/m", modelStrict: true, sampling: { temperature: 0.4 }, directives: "Be brief.",
      repo: { repoId: "r1", defaultBranch: "main" }, agentLabel: "Ada",
    });
  });

  it("returns null for a frame with no task content", () => {
    expect(readRelayDispatchFrame("task.assign", { type: "task.assign", task: { title: " " } })).toBeNull();
  });
});
