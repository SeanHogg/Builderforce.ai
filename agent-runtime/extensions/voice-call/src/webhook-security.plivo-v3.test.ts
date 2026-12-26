import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import type { WebhookContext } from "./types.js";
import { verifyPlivoWebhook } from "./webhook-security.js";

// Every signed string below is written out by hand. Do not build one from the
// request: a helper that repeats the algorithm would repeat its mistakes too.

const TOKEN = "test-auth-token";
const NONCE = "nonce-1";
const URL_BASE = "https://example.com/voice/webhook";

function sign(signedString: string, token = TOKEN): string {
  return crypto.createHmac("sha256", token).update(signedString).digest("base64");
}

function verify(request: {
  signedString: string;
  search?: string;
  body?: string;
  method?: WebhookContext["method"];
  nonce?: string;
  token?: string;
  extraHeaders?: Record<string, string>;
}) {
  return verifyPlivoWebhook(
    {
      headers: {
        host: "example.com",
        "x-plivo-signature-v3": sign(request.signedString),
        "x-plivo-signature-v3-nonce": request.nonce ?? NONCE,
        ...request.extraHeaders,
      },
      rawBody: request.body ?? "",
      url: `${URL_BASE}${request.search ?? ""}`,
      method: request.method ?? "POST",
    },
    request.token ?? TOKEN,
  );
}

describe("Plivo V3 signed string", () => {
  it.each([
    {
      name: "query and POST params, both out of order",
      search: "?b=2&a=1",
      body: "K2=v2&K1=v1",
      signedString: "https://example.com/voice/webhook?a=1&b=2.K1v1K2v2.nonce-1",
    },
    {
      name: "POST params with no query",
      search: "",
      body: "K2=v2&K1=v1",
      signedString: "https://example.com/voice/webhook?K1v1K2v2.nonce-1",
    },
    {
      name: "query with an empty body",
      search: "?b=2&a=1",
      body: "",
      signedString: "https://example.com/voice/webhook?a=1&b=2.nonce-1",
    },
    {
      name: "neither query nor POST params",
      search: "",
      body: "",
      signedString: "https://example.com/voice/webhook.nonce-1",
    },
    {
      name: "repeated keys with unsorted values",
      search: "?k=z&k=a&b=2&k=m",
      body: "P=9&P=10&A=x",
      signedString: "https://example.com/voice/webhook?b=2&k=a&k=m&k=z.AxP10P9.nonce-1",
    },
    {
      name: "upper and lower case keys, sorted by code unit",
      search: "?b=1&B=2&a=3&_x=4",
      body: "to=4&from=2&To=1&From=3",
      signedString:
        "https://example.com/voice/webhook?B=2&_x=4&a=3&b=1.From3To1from2to4.nonce-1",
    },
    {
      name: "numeric keys, sorted as text",
      search: "?9=x&10=y",
      body: "9=x&10=y",
      signedString: "https://example.com/voice/webhook?10=y&9=x.10y9x.nonce-1",
    },
    {
      name: "percent-encoded, plus and empty values, all decoded",
      search: "?phone=%2B1555&msg=hello+world&pct=%26%3D&empty=",
      body: "Speech=caf%C3%A9+au+lait&From=%2B15550000000&Digits=",
      signedString:
        "https://example.com/voice/webhook?empty=&msg=hello world&pct=&=&phone=+1555.DigitsFrom+15550000000Speechcafé au lait.nonce-1",
    },
  ])("accepts $name", ({ search, body, signedString }) => {
    expect(verify({ search, body, signedString })).toMatchObject({ ok: true, version: "v3" });
  });

  it("accepts a GET signed over its sorted query", () => {
    const result = verify({
      method: "GET",
      search: "?b=2&a=1",
      signedString: "https://example.com/voice/webhook?a=1&b=2.nonce-1",
    });
    expect(result).toMatchObject({ ok: true, version: "v3" });
  });
});

describe("Plivo V3 rejections", () => {
  const search = "?b=2&a=1";
  const body = "K2=v2&K1=v1";
  const signedString = "https://example.com/voice/webhook?a=1&b=2.K1v1K2v2.nonce-1";
  const invalid = { ok: false, version: "v3", reason: "Invalid Plivo V3 signature" };

  it.each([
    {
      name: "query and POST separators swapped",
      wrong: "https://example.com/voice/webhook?a1b2.K1=v1&K2=v2.nonce-1",
    },
    {
      name: "POST params joined like a query",
      wrong: "https://example.com/voice/webhook?a=1&b=2.K1=v1&K2=v2.nonce-1",
    },
    {
      name: "no dot between query and POST params",
      wrong: "https://example.com/voice/webhook?a=1&b=2K1v1K2v2.nonce-1",
    },
    {
      name: "params left in request order",
      wrong: "https://example.com/voice/webhook?b=2&a=1.K2v2K1v1.nonce-1",
    },
  ])("rejects a signature over $name", ({ wrong }) => {
    expect(verify({ search, body, signedString: wrong })).toMatchObject(invalid);
  });

  it("rejects a changed POST value", () => {
    expect(verify({ search, body: "K2=v2&K1=other", signedString })).toMatchObject(invalid);
  });

  it("rejects a changed query value", () => {
    expect(verify({ search: "?b=2&a=9", body, signedString })).toMatchObject(invalid);
  });

  it("rejects a changed nonce", () => {
    expect(verify({ search, body, signedString, nonce: "nonce-2" })).toMatchObject(invalid);
  });

  it("rejects the wrong auth token", () => {
    expect(verify({ search, body, signedString, token: "other-token" })).toMatchObject(invalid);
  });

  it("rejects an unsupported method even when the signature matches", () => {
    const result = verify({ search, body, signedString, method: "PUT" });
    expect(result).toMatchObject({ ok: false, version: "v3" });
    expect(result.reason).toBe("Unsupported HTTP method for Plivo V3 signature: PUT");
  });

  it("does not fall back to a valid V2 signature when V3 is invalid", () => {
    const v2Headers = {
      "x-plivo-signature-v2": sign("https://example.com/voice/webhooknonce-1"),
      "x-plivo-signature-v2-nonce": NONCE,
    };

    // Control: the same V2 headers pass on their own.
    const v2Only = verifyPlivoWebhook(
      {
        headers: { host: "example.com", ...v2Headers },
        rawBody: body,
        url: `${URL_BASE}${search}`,
        method: "POST",
      },
      TOKEN,
    );
    expect(v2Only).toMatchObject({ ok: true, version: "v2" });

    const result = verify({
      search,
      body,
      signedString: "not the signed string",
      extraHeaders: v2Headers,
    });
    expect(result).toMatchObject(invalid);
  });
});

describe("Plivo V3 param names that exist on Object.prototype", () => {
  const names = ["constructor", "__proto__", "toString", "hasOwnProperty"];

  it.each(names)("regression: an unsigned body with %s=1 is rejected, not thrown", (name) => {
    const result = verify({ body: `${name}=1`, signedString: "not the signed string" });
    expect(result).toMatchObject({ ok: false, version: "v3" });
  });

  it.each(names)("regression: an unsigned query with %s=1 is rejected, not thrown", (name) => {
    const result = verify({ search: `?${name}=1`, signedString: "not the signed string" });
    expect(result).toMatchObject({ ok: false, version: "v3" });
  });

  it("regression: they are signed like any other param", () => {
    const result = verify({
      search: "?constructor=1",
      body: "constructor=3&__proto__=2",
      signedString:
        "https://example.com/voice/webhook?constructor=1.__proto__2constructor3.nonce-1",
    });
    expect(result).toMatchObject({ ok: true, version: "v3" });
  });
});
