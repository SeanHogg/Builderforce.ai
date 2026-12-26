import { describe, expect, it } from "vitest";
import { resolveEnvCacheMs } from "./cache-utils.js";

describe("resolveEnvCacheMs", () => {
  it.each([
    [undefined, 200],
    ["abc", 200],
    ["", 0],
    ["   ", 0],
    ["0", 0],
    ["-5", 0],
    [" 750 ", 750],
    ["12ms", 12],
  ])("reads %j as %d", (value, expected) => {
    expect(resolveEnvCacheMs(value, 200)).toBe(expected);
  });
});
