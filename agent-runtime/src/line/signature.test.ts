import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { validateLineSignature } from "./signature.js";

const SECRET = "channel-secret";
const BODY = '{"events":[{"text":"café"}]}';
const VALID = crypto.createHmac("SHA256", SECRET).update(BODY).digest("base64");

describe("validateLineSignature", () => {
  it("accepts the body's own signature", () => {
    expect(validateLineSignature(BODY, VALID, SECRET)).toBe(true);
  });

  it("rejects another body, another secret, and a truncated or empty signature", () => {
    expect(validateLineSignature(`${BODY} `, VALID, SECRET)).toBe(false);
    expect(validateLineSignature(BODY, VALID, "other-secret")).toBe(false);
    expect(validateLineSignature(BODY, VALID.slice(0, -1), SECRET)).toBe(false);
    expect(validateLineSignature(BODY, "", SECRET)).toBe(false);
  });

  it("a same-length signature containing é is rejected, not thrown", () => {
    expect(validateLineSignature(BODY, `é${VALID.slice(1)}`, SECRET)).toBe(false);
  });
});
