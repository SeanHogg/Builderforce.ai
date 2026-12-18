import { describe, expect, it, vi } from "vitest";
import type { GatewayService } from "../daemon/service.js";
import { formatServiceStatusValue, readServiceStatusSummary } from "./status.service-summary.js";

function makeService(overrides: Partial<GatewayService> = {}): GatewayService {
  return {
    label: "systemd",
    loadedText: "enabled",
    notLoadedText: "disabled",
    isLoaded: vi.fn().mockResolvedValue(true),
    readRuntime: vi.fn().mockResolvedValue({ status: "running", pid: 42 }),
    readCommand: vi.fn().mockResolvedValue({ programArguments: ["node", "gateway"] }),
    ...overrides,
  } as unknown as GatewayService;
}

describe("status service summary (status + status --all)", () => {
  it("renders a healthy service row", async () => {
    const summary = await readServiceStatusSummary(makeService());
    expect(summary).toEqual({
      label: "systemd",
      installed: true,
      loadedText: "enabled",
      runtimeShort: "running (pid 42)",
    });
    expect(formatServiceStatusValue(summary)).toBe("systemd installed · enabled · running (pid 42)");
  });

  it("renders a service whose command is absent as not installed", async () => {
    const summary = await readServiceStatusSummary(
      makeService({ readCommand: vi.fn().mockResolvedValue(null) }),
    );
    expect(formatServiceStatusValue(summary)).toBe("systemd not installed");
  });

  it("regression: a failed runtime read shows unavailable (<reason>) instead of a blank runtime", async () => {
    const summary = await readServiceStatusSummary(
      makeService({ readRuntime: vi.fn().mockRejectedValue(new Error("systemctl timed out")) }),
    );
    expect(formatServiceStatusValue(summary)).toBe(
      "systemd installed · enabled · unknown (unavailable (systemctl timed out))",
    );
  });

  it("regression: a failed load probe shows unavailable (<reason>) instead of 'not loaded'", async () => {
    const summary = await readServiceStatusSummary(
      makeService({ isLoaded: vi.fn().mockRejectedValue(new Error("no systemd user bus")) }),
    );
    expect(summary.loadedText).toBe("unavailable (no systemd user bus)");
  });

  it("regression: a failed command read shows unavailable (<reason>) instead of 'not installed'", async () => {
    const summary = await readServiceStatusSummary(
      makeService({ readCommand: vi.fn().mockRejectedValue(new Error("EACCES")) }),
    );
    expect(summary.installed).toBeNull();
    expect(formatServiceStatusValue(summary)).toBe("systemd unavailable (EACCES)");
  });

  it("regression: a service that throws synchronously yields an unavailable row, not a dropped one", async () => {
    const summary = await readServiceStatusSummary(
      makeService({
        isLoaded: vi.fn(() => {
          throw new Error("unsupported platform");
        }),
      }),
    );
    expect(formatServiceStatusValue(summary)).toBe("systemd unavailable (unsupported platform)");
  });
});
