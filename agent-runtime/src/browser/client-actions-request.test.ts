import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  browserClearPermissions,
  browserCookies,
  browserPageErrors,
  browserRequests,
  browserSetLocale,
  browserStorageGet,
} from "./client-actions.js";
import { buildBrowserQuery, postBrowserJson } from "./client-actions-request.js";
import { browserFocusTab } from "./client.js";

const BASE = "http://127.0.0.1:18791";

describe("browser action requests", () => {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      ({ ok: true, json: async () => ({ ok: true, targetId: "t1" }) }) as unknown as Response,
  );

  function lastCall() {
    const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
    return { url, method: init?.method, body: init?.body };
  }

  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds a query from the set parameters only, keeping a false flag", () => {
    expect(buildBrowserQuery({ level: "", targetId: "t 1", clear: false, profile: undefined })).toBe(
      "?targetId=t+1&clear=false",
    );
    expect(buildBrowserQuery({ profile: undefined })).toBe("");
  });

  it("posts a JSON body and addresses the profile in the query", async () => {
    await postBrowserJson(`${BASE}/`, "/act", { kind: "close" }, { profile: "my work" });
    expect(lastCall()).toEqual({
      url: `${BASE}/act?profile=my%20work`,
      method: "POST",
      body: JSON.stringify({ kind: "close" }),
    });
  });

  it("regression: read routes keep their parameters and order", async () => {
    await browserPageErrors(BASE, { targetId: "t1", clear: true, profile: "p" });
    expect(lastCall().url).toBe(`${BASE}/errors?targetId=t1&clear=true&profile=p`);
    await browserRequests(BASE, { targetId: "t1", filter: "api", clear: false });
    expect(lastCall().url).toBe(`${BASE}/requests?targetId=t1&filter=api&clear=false`);
    await browserCookies(BASE);
    expect(lastCall().url).toBe(`${BASE}/cookies`);
    await browserStorageGet(BASE, { kind: "local", key: "k", targetId: "t1" });
    expect(lastCall().url).toBe(`${BASE}/storage/local?targetId=t1&key=k`);
  });

  it("regression: write routes keep their bodies", async () => {
    await browserSetLocale(BASE, { locale: "de-DE", targetId: "t1", profile: "p" });
    expect(lastCall()).toEqual({
      url: `${BASE}/set/locale?profile=p`,
      method: "POST",
      body: JSON.stringify({ targetId: "t1", locale: "de-DE" }),
    });
    await browserClearPermissions(BASE);
    expect(lastCall()).toEqual({
      url: `${BASE}/set/geolocation`,
      method: "POST",
      body: JSON.stringify({ clear: true }),
    });
    await browserFocusTab(BASE, "t2");
    expect(lastCall()).toEqual({
      url: `${BASE}/tabs/focus`,
      method: "POST",
      body: JSON.stringify({ targetId: "t2" }),
    });
  });
});
