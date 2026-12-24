import { describe, expect, it } from "vitest";
import { manifestJsonProblem, MAX_MANIFEST_JSON_DEPTH, parseManifestBytes } from "./tenantManifestJson.js";

/** `depth` levels of nesting: arrays inside a top-level object (level 1). */
const nested = (depth: number): unknown => {
  let value: unknown = [];
  for (let level = 2; level < depth; level += 1) value = [value];
  return { x: value };
};

describe("tenantManifestJson — the sidecar text as bfi's serde_json reads it", () => {
  it("regression: invalid UTF-8 and a byte-order mark throw, never decode leniently", () => {
    expect(() => parseManifestBytes(Uint8Array.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]))).toThrow();
    expect(() => parseManifestBytes(new TextEncoder().encode('\ufeff{"a":1}'))).toThrow();
    expect(parseManifestBytes(new TextEncoder().encode('{"a":"\u00e9"}'))).toEqual({ a: "\u00e9" });
  });

  it("regression: a lone surrogate in any string or key is a problem; a pair is not", () => {
    expect(manifestJsonProblem(JSON.parse('{"license":"\\ud800"}'))).toMatch(/lone UTF-16 surrogate/);
    expect(manifestJsonProblem(JSON.parse('{"m":{"\\udc00x":0.5}}'))).toMatch(/key with a lone/);
    expect(manifestJsonProblem({ files: [{ path: "a\ud800" }] })).toMatch(/lone UTF-16 surrogate/);
    expect(manifestJsonProblem(JSON.parse('{"license":"\\ud83d\\ude00"}'))).toBeUndefined();
  });

  it("regression: nesting is capped at serde_json's limit, counting the top-level object as 1", () => {
    expect(MAX_MANIFEST_JSON_DEPTH).toBe(127);
    expect(manifestJsonProblem(nested(127))).toBeUndefined();
    expect(manifestJsonProblem(nested(128))).toMatch(/nests deeper than 127/);
  });

  it("regression: a number that is not finite is a problem anywhere; 1e-400 (0) is not", () => {
    expect(manifestJsonProblem(JSON.parse('{"x":1e400}'))).toMatch(/not finite/);
    expect(manifestJsonProblem(JSON.parse('{"x":[-1e400]}'))).toMatch(/not finite/);
    expect(manifestJsonProblem({ x: Number.NaN })).toMatch(/not finite/);
    expect(manifestJsonProblem(JSON.parse('{"x":1e-400,"y":null,"z":true}'))).toBeUndefined();
  });
});
