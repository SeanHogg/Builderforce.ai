import { describe, expect, it } from "vitest";
import { telemetryMb } from "./telemetryMb";

describe("telemetryMb", () => {
  it("keeps the fixed-unit log figure: MB, one decimal, no space", () => {
    expect(telemetryMb(0)).toBe("0.0MB");
    expect(telemetryMb(1048576)).toBe("1.0MB");
    expect(telemetryMb(2 * 1024 ** 3)).toBe("2048.0MB");
    expect(telemetryMb(1572864)).toBe("1.5MB");
  });
});
