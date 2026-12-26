import { describe, expect, it } from "vitest";
import { resolveConfigEntry } from "./config-eval.js";

type Entry = { enabled?: boolean };

describe("resolveConfigEntry", () => {
  it("returns the named entry", () => {
    const entries: Record<string, Entry> = { a: { enabled: false } };
    expect(resolveConfigEntry(entries, "a")).toBe(entries.a);
    expect(resolveConfigEntry(entries, "b")).toBeUndefined();
  });

  it("ignores a missing or malformed map or entry", () => {
    expect(resolveConfigEntry(undefined, "a")).toBeUndefined();
    expect(resolveConfigEntry("a" as unknown as Record<string, Entry>, "0")).toBeUndefined();
    const malformed = { a: true, b: null } as unknown as Record<string, Entry>;
    expect(resolveConfigEntry(malformed, "a")).toBeUndefined();
    expect(resolveConfigEntry(malformed, "b")).toBeUndefined();
  });
});
