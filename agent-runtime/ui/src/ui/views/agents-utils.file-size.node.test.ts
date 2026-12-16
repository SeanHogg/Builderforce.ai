import { describe, expect, it } from "vitest";
import { agentFileSizeLabel } from "./agents-utils.ts";

describe("agentFileSizeLabel", () => {
  it("regression: an unknown size still reads as a dash", () => {
    expect(agentFileSizeLabel(undefined)).toBe("-");
    expect(agentFileSizeLabel(Number.NaN)).toBe("-");
    expect(agentFileSizeLabel(Number.POSITIVE_INFINITY)).toBe("-");
  });

  it("regression: a known size reads through the shared formatter: whole bytes, one decimal from KB on", () => {
    expect(agentFileSizeLabel(0)).toBe("0 B");
    expect(agentFileSizeLabel(512)).toBe("512 B");
    expect(agentFileSizeLabel(1536)).toBe("1.5 KB");
    expect(agentFileSizeLabel(15 * 1024)).toBe("15.0 KB");
    expect(agentFileSizeLabel(3 * 1024 ** 2)).toBe("3.0 MB");
  });
});
