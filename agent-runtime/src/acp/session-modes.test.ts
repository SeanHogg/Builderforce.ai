import { describe, expect, it } from "vitest";
import { listThinkingLevels } from "../auto-reply/thinking.js";
import { buildSessionModes, parseModeId } from "./session-modes.js";

describe("session modes", () => {
  it("advertises the thinking levels", () => {
    const modes = buildSessionModes();
    expect(modes.availableModes.map((m) => m.id)).toEqual(listThinkingLevels());
    expect(modes.currentModeId).toBe("off");
  });

  it("rejects unknown modes", () => {
    expect(() => parseModeId("bogus")).toThrow();
  });

  it("normalizes mode ids", () => {
    expect(parseModeId("HIGH")).toBe("high");
  });
});
