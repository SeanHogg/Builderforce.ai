import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebhookTarget } from "./monitor-shared.js";
import { handleBlueBubblesWebhookRequest, registerBlueBubblesWebhookTarget } from "./monitor.js";

// Only the token check is under test; an accepted event goes no further.
vi.mock("./monitor-processing.js", () => ({
  logVerbose: () => {},
  processMessage: async () => {},
  processReaction: async () => {},
}));

const PATH = "/bluebubbles-webhook";
const REACTION = JSON.stringify({
  type: "message-reaction",
  data: {
    handle: { address: "+15551234567" },
    isGroup: false,
    isFromMe: false,
    associatedMessageGuid: "msg-1",
    associatedMessageType: 2000,
  },
});

let unregister: (() => void) | undefined;

afterEach(() => {
  unregister?.();
  unregister = undefined;
});

/** Posts one webhook from a remote address; returns the status and whether the target took it. */
async function post(request: {
  password: string;
  headers?: Record<string, string>;
  query?: string;
}): Promise<{ status: number; accepted: boolean }> {
  const statusSink = vi.fn();
  unregister = registerBlueBubblesWebhookTarget({
    account: {
      accountId: "default",
      enabled: true,
      configured: true,
      config: { serverUrl: "http://localhost:1234", password: request.password },
    },
    config: {},
    runtime: {},
    core: {} as WebhookTarget["core"],
    path: PATH,
    statusSink,
  });
  const req = Object.assign(Readable.from([Buffer.from(REACTION)]), {
    method: "POST",
    url: `${PATH}${request.query ?? ""}`,
    headers: { host: "localhost", ...request.headers },
    socket: { remoteAddress: "192.168.1.100" },
  }) as unknown as IncomingMessage;
  const res = { statusCode: 0, setHeader: () => {}, end: () => {} };

  await handleBlueBubblesWebhookRequest(req, res as unknown as ServerResponse);
  unregister();
  unregister = undefined;
  return { status: res.statusCode, accepted: statusSink.mock.calls.length > 0 };
}

const ACCEPTED = { status: 200, accepted: true };
const REJECTED = { status: 401, accepted: false };

describe("BlueBubbles webhook token", () => {
  it("accepts a Bearer prefix in any case, on either side", async () => {
    for (const authorization of ["Bearer secret-token", "bearer secret-token", "secret-token"]) {
      expect(await post({ password: "secret-token", headers: { authorization } })).toEqual(
        ACCEPTED,
      );
    }
    expect(
      await post({ password: "Bearer secret-token", headers: { "x-password": "secret-token" } }),
    ).toEqual(ACCEPTED);
  });

  it("trims whitespace around the token and the password", async () => {
    expect(
      await post({
        password: " secret-token ",
        headers: { authorization: "  Bearer   secret-token  " },
      }),
    ).toEqual(ACCEPTED);
    expect(await post({ password: "secret-token", query: "?password=%20secret-token%20" })).toEqual(
      ACCEPTED,
    );
  });

  it("rejects a wrong token of the same length", async () => {
    expect(
      await post({ password: "secret-token", headers: { authorization: "Bearer secret-tokeN" } }),
    ).toEqual(REJECTED);
  });

  it("never matches an empty token, even when no password is set", async () => {
    for (const password of ["secret-token", "", "  "]) {
      expect(await post({ password })).toEqual(REJECTED);
      expect(await post({ password, query: "?password=" })).toEqual(REJECTED);
      expect(await post({ password, headers: { "x-password": "  " } })).toEqual(REJECTED);
    }
  });

  it("a multi-byte token is rejected without throwing, and matches itself", async () => {
    // Same number of characters as the password, one more byte.
    expect(
      await post({ password: "secret-token", headers: { "x-password": "écret-token1" } }),
    ).toEqual(REJECTED);
    expect(await post({ password: "secret-token", query: "?guid=%C3%A9ecret-token" })).toEqual(
      REJECTED,
    );
    expect(await post({ password: "pässwörd", query: "?guid=p%C3%A4ssw%C3%B6rd" })).toEqual(
      ACCEPTED,
    );
  });
});
