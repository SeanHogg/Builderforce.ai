import { describe, expect, it } from "vitest";
import { parseTimestampMs } from "./parse-timestamp.js";

describe("parseTimestampMs", () => {
  it("returns epoch milliseconds for an ISO timestamp", () => {
    expect(parseTimestampMs("2026-01-02T03:04:05.000Z")).toBe(Date.UTC(2026, 0, 2, 3, 4, 5));
    expect(parseTimestampMs("1970-01-01T00:00:00.000Z")).toBe(0);
  });

  it("returns null for a missing or unparseable value", () => {
    expect(parseTimestampMs(undefined)).toBeNull();
    expect(parseTimestampMs("")).toBeNull();
    expect(parseTimestampMs("not a date")).toBeNull();
  });
});
