import { describe, expect, it } from "vitest";
import { declaredAgentIdsOfManifest, declaredGrantsOfManifest, parseManifestSource } from "./declared.js";
import { grantFingerprint } from "./grantApproval.js";

const MANIFEST = JSON.stringify({
  name: "growth",
  agents: { sales: { role: "sales", tools: ["intel.sources.read"] }, junk: 3 },
  capabilities: { workforce: { autonomy: "supervised" } },
});

describe("declaredGrantsOfManifest", () => {
  it("reads the declared grants of a manifest with agents and stamps their fingerprint", () => {
    const declared = declaredGrantsOfManifest(parseManifestSource(MANIFEST));
    expect(declared?.grants.agents.map((agent) => agent.id)).toEqual(["sales"]);
    expect(declared?.fingerprint).toBe(grantFingerprint(declared!.grants));
  });
  it("is null for a manifest with no agents, an unparseable one, and none", () => {
    expect(declaredGrantsOfManifest(parseManifestSource('{"name":"x"}'))).toBeNull();
    expect(declaredGrantsOfManifest(parseManifestSource("nope"))).toBeNull();
    expect(declaredGrantsOfManifest(null)).toBeNull();
  });
});

describe("declaredAgentIdsOfManifest", () => {
  it("lists the record-valued agents only, and none for an absent manifest", () => {
    expect(declaredAgentIdsOfManifest(parseManifestSource(MANIFEST))).toEqual(["sales"]);
    expect(declaredAgentIdsOfManifest(undefined)).toEqual([]);
  });
});
