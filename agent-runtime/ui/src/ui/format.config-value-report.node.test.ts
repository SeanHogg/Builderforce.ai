import { afterEach, describe, expect, it, vi } from "vitest";
import { formatConfigValue } from "./format.ts";

describe("formatConfigValue serialisation failure", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("regression: an unserialisable value still shows n/a but reports the error", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(formatConfigValue(loop)).toBe("n/a");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[1]).toBeInstanceOf(TypeError);
  });

  it("regression: a serialisable value reports nothing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(formatConfigValue({ a: 1 })).toBe('{"a":1}');
    expect(warn).not.toHaveBeenCalled();
  });
});
