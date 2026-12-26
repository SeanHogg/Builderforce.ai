import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { generatePkce } from "./pkce.js";

describe("generatePkce", () => {
  it("defaults to a 32 byte hex verifier", () => {
    expect(generatePkce().verifier).toMatch(/^[0-9a-f]{64}$/);
  });

  it("supports a base64url verifier", () => {
    expect(generatePkce("base64url").verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("derives the S256 challenge from the verifier and never repeats", () => {
    const pair = generatePkce();
    expect(pair.challenge).toBe(createHash("sha256").update(pair.verifier).digest("base64url"));
    expect(generatePkce().verifier).not.toBe(pair.verifier);
  });
});
