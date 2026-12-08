import { describe, expect, it, vi } from "vitest";
import { FIXTURE_CONNECTOR, HACKER_NEWS_CONNECTOR, type SourceConnector } from "./intel.js";
import { liveSourceHosts, pageFetchSource, sourceFetchOf } from "./sourceHosts.js";

const manifest = (sources: Record<string, { connector: string; enabled?: boolean }>) => ({
  name: "growth",
  agents: { executive: { role: "supervisor", tools: [] } },
  capabilities: { workforce: { executive: "executive" }, intelligence: { sources } },
});

describe("liveSourceHosts", () => {
  it("is the Hacker News API host for an enabled hacker-news source", () => {
    expect(liveSourceHosts(manifest({ hn: { connector: "hacker-news", enabled: true } }))).toEqual(["hacker-news.firebaseio.com"]);
  });

  it("widens nothing for a source that is off, a fixture, or an unknown connector", () => {
    expect(liveSourceHosts(manifest({ off: { connector: "hacker-news", enabled: false }, fx: { connector: "fixture", enabled: true }, nope: { connector: "mystery", enabled: true } }))).toEqual([]);
  });

  it("is empty for a manifest with no sources, and dedupes hosts", () => {
    expect(liveSourceHosts(manifest({}))).toEqual([]);
    expect(liveSourceHosts(manifest({ a: { connector: "hacker-news", enabled: true }, b: { connector: "hacker-news", enabled: true } }))).toHaveLength(1);
  });

  it("reads a host's own connector's declared hosts, lower-cased", () => {
    const custom = { id: "wire", name: "Wire", category: "news", capabilities: ["fetch"], commercialUse: true, network: true, hosts: ["API.Wire.Example"], fetch: async () => ({ items: [] }) } as SourceConnector;
    expect(liveSourceHosts(manifest({ w: { connector: "wire", enabled: true } }), [FIXTURE_CONNECTOR, HACKER_NEWS_CONNECTOR, custom])).toEqual(["api.wire.example"]);
  });
});

describe("pageFetchSource", () => {
  // The guard reads a real response (headers, body stream), as a browser's fetch gives.
  const response = () => new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  const hnManifest = manifest({ hn: { connector: "hacker-news", enabled: true } });

  it("regression: Hacker News is read through the declared host only, with no credentials", async () => {
    const inner = vi.fn(async (_url: string, _init?: RequestInit) => response());
    const source = pageFetchSource(hnManifest, inner as unknown as typeof fetch)!;
    await source("https://hacker-news.firebaseio.com/v0/topstories.json");
    expect(inner).toHaveBeenCalledWith("https://hacker-news.firebaseio.com/v0/topstories.json", expect.objectContaining({ credentials: "omit", method: "GET" }));
    await expect(source("https://evil.example/x")).rejects.toThrow();
    expect(inner).toHaveBeenCalledOnce();
  });

  it("is none when no enabled live source is declared", () => {
    expect(pageFetchSource(manifest({ hn: { connector: "hacker-news", enabled: false } }))).toBeUndefined();
    expect(pageFetchSource(manifest({}))).toBeUndefined();
  });
});

describe("the page source guard (migrated from restrictSourceFetch)", () => {
  const hnManifest = manifest({ hn: { connector: "hacker-news", enabled: true } });
  const answer = () => new Response("[1,2]", { status: 200, headers: { "content-type": "application/json" } });

  it("passes an allowed https host through and reads its JSON", async () => {
    const inner = vi.fn(async () => answer());
    const read = await pageFetchSource(hnManifest, inner as unknown as typeof fetch)!("https://hacker-news.firebaseio.com/v0/topstories.json");
    expect(read.ok).toBe(true);
    await expect(read.json()).resolves.toEqual([1, 2]);
    expect(inner).toHaveBeenCalledOnce();
  });

  it("refuses another host, http:, a port, credentials and a malformed URL without calling fetch", async () => {
    const inner = vi.fn(async () => answer());
    const restricted = pageFetchSource(hnManifest, inner as unknown as typeof fetch)!;
    for (const url of ["https://evil.example/x", "http://hacker-news.firebaseio.com/x", "https://hacker-news.firebaseio.com:8443/x", "https://u:p@hacker-news.firebaseio.com/x", "nope"]) {
      await expect(restricted(url), url).rejects.toThrow();
    }
    expect(inner).not.toHaveBeenCalled();
  });

  it("regression: follows no redirect, sends no cookies and caps the body, like the launcher host", async () => {
    const inner = vi.fn(async (_url: string, _init?: RequestInit) => new Response("", { status: 302, headers: { location: "https://evil.example/" } }));
    const read = await pageFetchSource(hnManifest, inner as unknown as typeof fetch)!("https://hacker-news.firebaseio.com/v0/x.json");
    expect(read.ok).toBe(false);
    expect(inner.mock.calls[0]![1]).toMatchObject({ redirect: "manual", credentials: "omit", method: "GET" });
    const big = vi.fn(async () => new Response("x".repeat(3 * 1024 * 1024), { status: 200 }));
    await expect(pageFetchSource(hnManifest, big as unknown as typeof fetch)!("https://hacker-news.firebaseio.com/v0/x.json")).rejects.toThrow("larger than");
  });

  it("follows the manifest's hosts as read per request", async () => {
    const inner = vi.fn(async () => answer());
    const source = pageFetchSource(hnManifest, inner as unknown as typeof fetch)!;
    await expect(source("https://hacker-news.firebaseio.com/v0/a.json")).resolves.toMatchObject({ status: 200 });
  });
});

describe("sourceFetchOf", () => {
  it("reads a host's { status, body } answer as a fetch-like response, and passes the abort signal along", async () => {
    const seen: unknown[] = [];
    const fetchLike = sourceFetchOf(async (request, signal) => {
      seen.push([request, signal]);
      return { status: 404, body: "{}" };
    });
    const controller = new AbortController();
    const read = await fetchLike("https://a.example/x", { signal: controller.signal });
    expect(read).toMatchObject({ ok: false, status: 404 });
    expect(seen).toEqual([[{ url: "https://a.example/x" }, controller.signal]]);
  });
});
