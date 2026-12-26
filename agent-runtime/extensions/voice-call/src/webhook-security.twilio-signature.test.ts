import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { TwilioProvider } from "./providers/twilio.js";
import { verifyTwilioWebhook } from "./webhook-security.js";

const TOKEN = "test-auth-token";
const URL_BASE = "https://example.com/voice/webhook";

// The signed string is written out by hand: the URL, then the params sorted by key.
const VALID = crypto
  .createHmac("sha1", TOKEN)
  .update("https://example.com/voice/webhookA1B2")
  .digest("base64");

function verify(signature: string) {
  return verifyTwilioWebhook(
    {
      headers: { host: "example.com", "x-twilio-signature": signature },
      rawBody: "B=2&A=1",
      url: URL_BASE,
      method: "POST",
    },
    TOKEN,
  );
}

describe("Twilio signature comparison", () => {
  it("accepts the equal signature", () => {
    expect(verify(VALID)).toEqual({ ok: true, verificationUrl: URL_BASE });
  });

  it("rejects an unequal signature of the same length", () => {
    const unequal = `${VALID.startsWith("A") ? "B" : "A"}${VALID.slice(1)}`;
    expect(unequal).toHaveLength(28);
    expect(verify(unequal).ok).toBe(false);
  });

  it("rejects a shorter or longer signature", () => {
    expect(verify(VALID.slice(0, -1)).ok).toBe(false);
    expect(verify(`${VALID}A`).ok).toBe(false);
  });

  it("regression: a 28-character signature containing é is rejected, not thrown", () => {
    const signature = `é${VALID.slice(1)}`;
    expect(signature).toHaveLength(28);
    expect(verify(signature)).toMatchObject({
      ok: false,
      reason: `Invalid signature for URL: ${URL_BASE}`,
    });
  });
});

describe("Twilio media stream token comparison", () => {
  function issueToken() {
    const provider = new TwilioProvider(
      { accountSid: "AC123", authToken: "secret" },
      { publicUrl: "https://example.com", streamPath: "/voice/stream" },
    );
    const result = provider.parseWebhookEvent({
      headers: {},
      rawBody: "CallStatus=ringing&Direction=inbound&CallSid=CA456",
      url: "https://example.com/voice/twilio",
      method: "POST",
    });
    const token = /name="token" value="([^"]+)"/.exec(result.providerResponseBody ?? "")?.[1] ?? "";
    return { provider, token };
  }

  it("accepts only the issued token", () => {
    const { provider, token } = issueToken();
    expect(token).not.toBe("");
    expect(provider.isValidStreamToken("CA456", token)).toBe(true);
    expect(provider.isValidStreamToken("CA456", `${token}A`)).toBe(false);
    expect(provider.isValidStreamToken("CA456", "")).toBe(false);
    expect(provider.isValidStreamToken("CA456")).toBe(false);
    expect(provider.isValidStreamToken("CA999", token)).toBe(false);
  });

  it("regression: a same-length token containing é is rejected, not thrown", () => {
    const { provider, token } = issueToken();
    expect(provider.isValidStreamToken("CA456", `é${token.slice(1)}`)).toBe(false);
  });
});
