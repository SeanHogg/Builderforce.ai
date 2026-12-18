import { describe, expect, it } from "vitest";
import type { ConfigFileSnapshot } from "../../config/types.js";
import { readConfigSnapshotForStatus, summarizeConfigSnapshot } from "./status.gather.js";

describe("status config snapshot summary", () => {
  it("summarizes a readable snapshot as before", async () => {
    const snapshot = {
      path: "/home/u/.builderforce/config.json",
      exists: true,
      valid: false,
      issues: [{ path: "gateway.port", message: "must be a number" }],
    } as unknown as ConfigFileSnapshot;
    const read = await readConfigSnapshotForStatus({ readConfigFileSnapshot: async () => snapshot });
    expect(summarizeConfigSnapshot(read, "/fallback.json", undefined)).toEqual({
      path: "/home/u/.builderforce/config.json",
      exists: true,
      valid: false,
      issues: [{ path: "gateway.port", message: "must be a number" }],
      controlUi: undefined,
    });
  });

  it("regression: an empty snapshot path falls back to the resolved config path (an empty path names no file)", async () => {
    const snapshot = { path: "", exists: false, valid: true, issues: [] } as unknown as ConfigFileSnapshot;
    const read = await readConfigSnapshotForStatus({ readConfigFileSnapshot: async () => snapshot });
    expect(summarizeConfigSnapshot(read, "/fallback.json", undefined).path).toBe("/fallback.json");
  });

  it("regression: a failed snapshot read shows as invalid with an unavailable (<reason>) issue, not a silently valid config", async () => {
    const read = await readConfigSnapshotForStatus({
      readConfigFileSnapshot: async () => {
        throw new Error("EACCES: permission denied");
      },
    });
    expect(summarizeConfigSnapshot(read, "/fallback.json", undefined)).toEqual({
      path: "/fallback.json",
      exists: false,
      valid: false,
      issues: [{ path: "", message: "unavailable (EACCES: permission denied)" }],
      controlUi: undefined,
    });
  });
});
