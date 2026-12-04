import { describe, expect, it, vi } from "vitest";
import { runWorkspaceScan, type WorkspaceScanPorts } from "./workspaceScanRun";
import type { BuilderforceScope } from "./builderforceScopes";

const ROUTE = { kind: "gateway" } as never;

function ports(calls: string[], over: Partial<WorkspaceScanPorts> = {}): WorkspaceScanPorts {
  return {
    root: () => "/ws",
    registerWorkspace: () => undefined,
    refreshSymbolIndex: async () => undefined,
    policyResolved: async () => undefined,
    key: async () => undefined,
    resolveRoute: async () => ROUTE,
    noModelReason: () => null,
    routeRequiresSignIn: () => true,
    promptNoModel: () => undefined,
    scan: vi.fn(async (root: string) => { calls.push(`scan:${root}`); return { grounding: "g", manifests: [], overview: "" }; }),
    setGrounding: () => undefined,
    syncAllowed: () => false,
    afterScan: async () => undefined,
    withProgress: async (_t, work) => work(),
    info: () => undefined,
    error: (m) => calls.push(`error:${m}`),
    ...over,
  };
}

const SCOPES: BuilderforceScope[] = [
  { root: "/ws", rel: "", kind: "folder" },
  { root: "/ws/a", rel: "a", kind: "checkout" },
];

describe("runWorkspaceScan layout upgrade", () => {
  it("upgrades each scope BEFORE that scope's scan", async () => {
    const calls: string[] = [];
    await runWorkspaceScan(ports(calls, {
      scopes: async () => SCOPES,
      upgradeScope: async (s) => { calls.push(`upgrade:${s.root}`); },
    }), false);
    expect(calls).toEqual(["upgrade:/ws", "scan:/ws", "upgrade:/ws/a", "scan:/ws/a"]);
  });

  it("regression: a failed upgrade is reported through the error port and that scope's scan still runs", async () => {
    const calls: string[] = [];
    await runWorkspaceScan(ports(calls, {
      scopes: async () => SCOPES,
      upgradeScope: async (s) => { if (s.rel === "a") throw new Error("boom"); },
    }), false);
    expect(calls.filter((c) => c.startsWith("error:"))).toHaveLength(1);
    expect(calls).toContain("scan:/ws/a");
    expect(calls).toContain("scan:/ws");
  });
});
