import { describe, expect, it } from "vitest";
import type { CapabilityProvider } from "@builderforce/agent-tools";
import { onPremContextExecutorIds, onPremPrefetchRegistry } from "./onprem-prefetch-port.js";

const caps = (over: Partial<CapabilityProvider>): CapabilityProvider => ({ capabilities: new Set(), ...over }) as CapabilityProvider;

describe("the on-prem PreFetch registry: ids derived from the executors built", () => {
  it("regression: without the symbols capability no where-defined row is registered", () => {
    const tree = caps({ repoRead: { searchCode: async () => ({ ok: true, matches: [] }) } as never });
    expect(onPremContextExecutorIds(tree)).toEqual(["context.pre-search"]);
    const ids = onPremPrefetchRegistry(tree).map((a) => a.id);
    expect(ids).not.toContain("symbols.where-defined");
    expect(ids).toContain("context.pre-search");
  });

  it("regression: a provider with nothing registers neither context row", () => {
    const ids = onPremPrefetchRegistry(caps({})).map((a) => a.id);
    expect(ids).not.toContain("symbols.where-defined");
    expect(ids).not.toContain("context.pre-search");
  });

  it("with the symbols capability both rows are registered", () => {
    const ids = onPremPrefetchRegistry(caps({ symbols: { find: async () => ({ ok: true, matches: [] }) } as never })).map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(["symbols.where-defined", "context.pre-search"]));
  });
});
