import { describe, expect, it } from "vitest";
import { HOST_DISPATCH_FRAME_TYPES, isHostDispatchFrameType } from "./hostDispatchFrame.js";

describe("isHostDispatchFrameType", () => {
  it("regression: task.assign AND task.broadcast both carry a dispatch payload (the relay reads both alike)", () => {
    expect([...HOST_DISPATCH_FRAME_TYPES]).toEqual(["task.assign", "task.broadcast"]);
    expect(isHostDispatchFrameType("task.assign")).toBe(true);
    expect(isHostDispatchFrameType("task.broadcast")).toBe(true);
  });

  it("rejects every other frame type and non-strings", () => {
    expect(isHostDispatchFrameType("remote.task")).toBe(false);
    expect(isHostDispatchFrameType("approval.request")).toBe(false);
    expect(isHostDispatchFrameType(undefined)).toBe(false);
    expect(isHostDispatchFrameType(1)).toBe(false);
  });
});
