import { describe, expect, it } from "vitest";
import { createSenderIdAllowCheck } from "./allow-from.js";

describe("createSenderIdAllowCheck", () => {
  const zalo = createSenderIdAllowCheck(/^(zalo|zl):/i);
  const zalouser = createSenderIdAllowCheck(/^(zalouser|zlu):/i);

  it("allows everyone on a wildcard and no one on an empty list", () => {
    expect(zalo("1", ["*"])).toBe(true);
    expect(zalo("1", [])).toBe(false);
  });

  it("ignores case and the channel's own prefix", () => {
    expect(zalo("AbC", ["ZL:aBc"])).toBe(true);
    expect(zalouser("AbC", ["zalouser:abc"])).toBe(true);
    expect(zalo("abc", ["abd"])).toBe(false);
  });

  it("an entry prefixed for the other channel, or padded, does not match", () => {
    expect(zalo("abc", ["zlu:abc"])).toBe(false);
    expect(zalouser("abc", ["zl:abc"])).toBe(false);
    expect(zalo("abc", [" abc "])).toBe(false);
  });
});
