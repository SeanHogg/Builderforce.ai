import { describe, expect, it } from "vitest";
import { formatBytes } from "./builderforcellm-syscheck.js";

describe("formatBytes (local-brain requirement messages)", () => {
  it("regression: whole KB and MB below a gigabyte, as before", () => {
    expect(formatBytes(5 * 1024 ** 2)).toBe("5 MB");
    expect(formatBytes(1023 * 1024)).toBe("1023 KB");
  });

  it("regression: a size under a kilobyte, or a bad size, reads as 0 KB", () => {
    expect(formatBytes(300)).toBe("0 KB");
    expect(formatBytes(-5)).toBe("0 KB");
    expect(formatBytes(Number.NaN)).toBe("0 KB");
  });

  it("regression: a disk past a terabyte reads in TB instead of thousands of GB", () => {
    expect(formatBytes(1.5 * 1024 ** 4)).toBe("1.5 TB");
    expect(formatBytes(15 * 1024 ** 3)).toBe("15.0 GB");
  });
});
