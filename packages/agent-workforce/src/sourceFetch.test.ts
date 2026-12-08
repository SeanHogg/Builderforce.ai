/**
 * Live sources reach the network only through the host's fetch port (`SourceFetch`): the launcher page's CSP blocks
 * `hacker-news.firebaseio.com` and `hn.algolia.com`, so a page never fetches them itself. With no port, a live source is
 * `unavailable` — a clear status, never a blocked request.
 */
import { describe, expect, it, vi } from "vitest";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { createSourceRegistry, FIXTURE_CONNECTOR, HACKER_NEWS_CONNECTOR, type SourceFetch } from "./intel.js";
import type { WorkforceSource } from "./org.js";
import { readWorkforce } from "./org.js";
import { relayFetchSource, startBrowserWorkforce, type AiForwarder, type BrowserWorkforceHost } from "./browser.js";

const usage = { retentionDays: 7, store: true, train: false, commercial: false } as WorkforceSource["usage"];
const hn = { id: "hn", connector: "hacker-news", params: { limit: 1 }, enabled: true, usage } as WorkforceSource;

const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const hackerNewsFetch = (urls: string[]): SourceFetch => async (url) => {
  urls.push(url);
  return answer(url.endsWith("topstories.json") ? [11] : { id: 11, title: "Ask HN: agents?", score: 3, descendants: 1, time: 1 });
};

describe("a live source with no fetch port", () => {
  it("regression: reports unavailable, never a blocked request", async () => {
    const registry = createSourceRegistry({ sources: [hn], connectors: [HACKER_NEWS_CONNECTOR] });
    const result = await registry.read("hn");
    expect(result).toMatchObject({ ok: false, sourceId: "hn", unavailable: true });
    expect(result.ok === false && result.reason).toMatch(/unavailable/);
  });

  it("never reaches for the page's own fetch", async () => {
    const pageFetch = vi.fn();
    vi.stubGlobal("fetch", pageFetch);
    try {
      await createSourceRegistry({ sources: [hn], connectors: [HACKER_NEWS_CONNECTOR] }).read("hn");
      expect(pageFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lists the source as unavailable, and a fixture source as available", () => {
    const fixture = { id: "fx", connector: "fixture", params: { items: [] }, enabled: true, usage } as WorkforceSource;
    const listed = createSourceRegistry({ sources: [hn, fixture], connectors: [HACKER_NEWS_CONNECTOR, FIXTURE_CONNECTOR] }).list();
    expect(listed.map((source) => [source.id, source.unavailable])).toEqual([["hn", true], ["fx", false]]);
  });

  it("stays off until a person turns it on, with or without a port", async () => {
    const off = { ...hn, enabled: false } as WorkforceSource;
    const urls: string[] = [];
    const registry = createSourceRegistry({ sources: [off], connectors: [HACKER_NEWS_CONNECTOR], context: { fetch: hackerNewsFetch(urls) } });
    expect(await registry.read("hn")).toMatchObject({ ok: false, reason: expect.stringContaining("off") });
    expect(urls).toEqual([]);
  });
});

describe("a live source with the host's fetch port", () => {
  it("reads through the port and nothing else", async () => {
    const urls: string[] = [];
    const registry = createSourceRegistry({ sources: [hn], connectors: [HACKER_NEWS_CONNECTOR], context: { fetch: hackerNewsFetch(urls) } });
    const result = await registry.read("hn");
    expect(result).toMatchObject({ ok: true, fresh: 1 });
    expect(urls.every((url) => url.startsWith("https://hacker-news.firebaseio.com/"))).toBe(true);
    expect(registry.list()[0]).toMatchObject({ unavailable: false });
  });
});

describe("relayFetchSource", () => {
  it("adapts the relay's { status, body } answer to a fetch-like response, calling it bound to the relay", async () => {
    const relay = { tag: "relay", async fetchSource(this: { tag: string }, request: { url: string }) { return { status: 200, body: JSON.stringify([this.tag, request.url]) }; } };
    const fetchSource = relayFetchSource(relay)!;
    const response = await fetchSource("https://example.test/x");
    expect(response).toMatchObject({ ok: true, status: 200 });
    expect(await response.json()).toEqual(["relay", "https://example.test/x"]);
  });

  it("reports a non-2xx answer as not ok", async () => {
    const fetchSource = relayFetchSource({ fetchSource: async () => ({ status: 503, body: "" }) })!;
    expect(await fetchSource("https://example.test")).toMatchObject({ ok: false, status: 503 });
  });

  it("regression: Hacker News is read through the host, not the page", async () => {
    const pageFetch = vi.fn();
    vi.stubGlobal("fetch", pageFetch);
    const asked: string[] = [];
    const relay = {
      async fetchSource(request: { url: string }) {
        asked.push(request.url);
        return { status: 200, body: JSON.stringify(request.url.endsWith("topstories.json") ? [11] : { id: 11, title: "Ask HN: agents?", score: 3, descendants: 1, time: 1 }) };
      },
    };
    try {
      const registry = createSourceRegistry({ sources: [hn], connectors: [HACKER_NEWS_CONNECTOR], context: { fetch: relayFetchSource(relay) } });
      expect(await registry.read("hn")).toMatchObject({ ok: true, fresh: 1 });
      expect(asked.length).toBeGreaterThan(0);
      expect(pageFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is none for a relay that has no fetch path, or no relay at all", () => {
    expect(relayFetchSource({ forwardAi: () => undefined })).toBeUndefined();
    expect(relayFetchSource(undefined)).toBeUndefined();
  });
});

describe("the browser host's fetchSource", () => {
  const manifest = {
    name: "growth",
    resources: { brain: { type: "ai", models: ["acme/model"] } },
    agents: { executive: { role: "supervisor", tools: [] } },
    capabilities: { workforce: { executive: "executive" }, intelligence: { sources: { hn: { connector: "hacker-news", enabled: true } } } },
  };
  const relay: AiForwarder = { async *forwardAi() { /* no model call in this test */ } };
  const host = (overrides: Partial<BrowserWorkforceHost> = {}): BrowserWorkforceHost => ({
    manifest, relay, environment: "preview", applicationId: "app-1",
    environmentPort: () => ({ call: async () => ({ ok: false }) }) as unknown as EnvironmentToolPort,
    readText: () => undefined, durable: false, report: () => undefined, ...overrides,
  });

  it("hands the port to the workforce's sources, so a live source can be read", async () => {
    const urls: string[] = [];
    const started = await startBrowserWorkforce(host({ fetchSource: hackerNewsFetch(urls) }));
    if (!started.ok) throw new Error("did not start");
    expect(await started.workforce.sources.read("hn")).toMatchObject({ ok: true });
    expect(urls.length).toBeGreaterThan(0);
  });

  it("regression: without a port the workforce's live source is unavailable", async () => {
    const started = await startBrowserWorkforce(host());
    if (!started.ok) throw new Error("did not start");
    expect(await started.workforce.sources.read("hn")).toMatchObject({ ok: false, unavailable: true });
    expect(readWorkforce(manifest).sources.map((source) => source.id)).toContain("hn");
  });
});
