import { describe, expect, it, vi } from "vitest";
import { FIXTURE_CONNECTOR, HACKER_NEWS_CONNECTOR, type SourceConnector } from "./intel.js";
import { liveSourceHosts, restrictSourceFetch } from "./sourceHosts.js";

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

describe("restrictSourceFetch", () => {
  const answer = { ok: true, status: 200, json: async () => [] };
  it("passes an allowed https host through", async () => {
    const inner = vi.fn(async () => answer);
    await expect(restrictSourceFetch(inner, ["hacker-news.firebaseio.com"])("https://hacker-news.firebaseio.com/v0/topstories.json")).resolves.toBe(answer);
    expect(inner).toHaveBeenCalledOnce();
  });

  it("refuses another host, http:, a port, credentials and a malformed URL without calling fetch", async () => {
    const inner = vi.fn(async () => answer);
    const restricted = restrictSourceFetch(inner, ["hacker-news.firebaseio.com"]);
    for (const url of ["https://evil.example/x", "http://hacker-news.firebaseio.com/x", "https://hacker-news.firebaseio.com:8443/x", "https://u:p@hacker-news.firebaseio.com/x", "nope"]) {
      await expect(restricted(url), url).rejects.toThrow();
    }
    expect(inner).not.toHaveBeenCalled();
  });
});
