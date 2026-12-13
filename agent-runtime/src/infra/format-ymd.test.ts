import { describe, expect, it } from "vitest";
import { formatYmd } from "./format-ymd.js";

describe("formatYmd", () => {
  it("regression: UTC compact form matches the former widearea-dns formatter", () => {
    expect(formatYmd(new Date(Date.UTC(2026, 0, 5, 23, 0, 0)), { utc: true })).toBe("20260105");
  });

  it("regression: local dashed form matches the former logging formatLocalDate", () => {
    expect(formatYmd(new Date(2026, 11, 9, 12, 0, 0), { separator: "-" })).toBe("2026-12-09");
  });
});
