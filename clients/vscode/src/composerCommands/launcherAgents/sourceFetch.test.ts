/**
 * The extension host's live-source handler: Node `fetch` (faked here) limited to the hosts of the manifest's enabled
 * live sources, with the launcher runtime's guard rules.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { launcherFetchSource, launcherSourceOptions } from "./sourceFetch";

const manifestText = (sources: Record<string, unknown>) =>
  JSON.stringify({
    version: 1,
    name: "growth",
    agents: { executive: { role: "supervisor", tools: [] } },
    capabilities: { workforce: { executive: "executive" }, intelligence: { sources } },
  });

const HN = "https://hacker-news.firebaseio.com/v0/topstories.json";
const signal = new AbortController().signal;

function fakeFetch(seen: string[]): typeof fetch {
  return (async (url: string) => {
    seen.push(url);
    return new Response("[11]", { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

describe("launcherFetchSource", () => {
  it("regression: Hacker News is read through the host, not the page", async () => {
    const seen: string[] = [];
    const handler = launcherFetchSource(manifestText({ hn: { connector: "hacker-news", enabled: true } }), fakeFetch(seen))!;
    await expect(handler({ url: HN }, signal)).resolves.toMatchObject({ status: 200, body: "[11]" });
    expect(seen).toEqual([HN]);
  });

  it("refuses a host the manifest does not declare, and http:", async () => {
    const seen: string[] = [];
    const handler = launcherFetchSource(manifestText({ hn: { connector: "hacker-news", enabled: true } }), fakeFetch(seen))!;
    await expect(handler({ url: "https://evil.example/x" }, signal)).rejects.toThrow("not an allowed source");
    await expect(handler({ url: HN.replace("https:", "http:") }, signal)).rejects.toThrow("Only https");
    expect(seen).toEqual([]);
  });

  it("is no route at all without an enabled live source, or without a manifest", () => {
    expect(launcherFetchSource(manifestText({ hn: { connector: "hacker-news", enabled: false } }))).toBeUndefined();
    expect(launcherFetchSource(manifestText({ fx: { connector: "fixture", enabled: true } }))).toBeUndefined();
    expect(launcherFetchSource(undefined)).toBeUndefined();
    expect(launcherFetchSource("not json")).toBeUndefined();
  });
});

describe("the launcher host wiring", () => {
  it("regression: host.ts hands createLocalLauncher the live-source read", () => {
    const host = readFileSync(new URL("../host.ts", import.meta.url), "utf8");
    expect(host).toMatch(/createLocalLauncher\(\{[^\n]*\.\.\.launcherSourceOptions\(admitted\)/);
  });

  it("gives a fetchSource for a manifest with an enabled live source, and none otherwise", () => {
    expect(launcherSourceOptions({ manifestText: manifestText({ hn: { connector: "hacker-news", enabled: true } }) }).fetchSource).toBeTypeOf("function");
    expect(launcherSourceOptions({ manifestText: manifestText({ fx: { connector: "fixture", enabled: true } }) })).toEqual({});
    expect(launcherSourceOptions({})).toEqual({});
  });

  it("regression: the allowlist is read from the current manifest on every request", async () => {
    const seen: string[] = [];
    const request: { manifestText?: string } = { manifestText: manifestText({ hn: { connector: "hacker-news", enabled: true } }) };
    const handler = launcherFetchSource(() => request.manifestText, fakeFetch(seen))!;
    await expect(handler({ url: HN }, signal)).resolves.toMatchObject({ status: 200 });
    request.manifestText = manifestText({ hn: { connector: "hacker-news", enabled: false } });
    await expect(handler({ url: HN }, signal)).rejects.toThrow("not an allowed source");
    expect(seen).toEqual([HN]);
  });
});
