import { describe, expect, it } from "vitest";
import { formatBytes } from "@builderforce/format-bytes";

describe("formatBytes (local-brain requirement messages)", () => {
  it("regression: one decimal from KB up, below a gigabyte too", () => {
    // regression: one byte format everywhere (2026-12-16)
    expect(formatBytes(5 * 1024 ** 2)).toBe("5.0 MB");
    // regression: one byte format everywhere (2026-12-16)
    expect(formatBytes(1023 * 1024)).toBe("1023.0 KB");
  });

  it("regression: a size under a kilobyte reads in bytes, a bad size as 0 B", () => {
    // regression: one byte format everywhere (2026-12-16)
    expect(formatBytes(300)).toBe("300 B");
    // regression: one byte format everywhere (2026-12-16)
    expect(formatBytes(-5)).toBe("0 B");
    // regression: one byte format everywhere (2026-12-16)
    expect(formatBytes(Number.NaN)).toBe("0 B");
  });

  it("regression: a disk past a terabyte reads in TB instead of thousands of GB", () => {
    expect(formatBytes(1.5 * 1024 ** 4)).toBe("1.5 TB");
    expect(formatBytes(15 * 1024 ** 3)).toBe("15.0 GB");
  });
});
