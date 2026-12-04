import { describe, expect, it, vi } from "vitest";
import { runWorkspaceScan, type WorkspaceScanPorts } from "./workspaceScanRun";
import type { BuilderforceScope } from "./builderforceScopes";

const ROUTE = { kind: "gateway" } as never;
const CONTAINER: BuilderforceScope[] = [
  { root: "/c", rel: "", kind: "folder" },
  { root: "/c/api", rel: "api", kind: "checkout" },
  { root: "/c/web", rel: "web", kind: "checkout" },
];

function ports(over: Partial<WorkspaceScanPorts> = {}) {
  const log: string[] = [];
  const grounding: string[] = [];
  const p: WorkspaceScanPorts = {
    root: () => "/c",
    registerWorkspace: (r) => log.push(`register:${r}`),
    refreshSymbolIndex: async (r) => { log.push(`index:${r}`); },
    policyResolved: async () => undefined,
    key: async () => "k",
    resolveRoute: async () => ROUTE,
    noModelReason: () => null,
    routeRequiresSignIn: () => true,
    promptNoModel: () => undefined,
    scopes: async () => CONTAINER,
    scan: vi.fn(async (r: string) => { log.push(`scan:${r}`); return { grounding: `map of ${r}`, manifests: [], overview: "" }; }),
    setGrounding: (g) => grounding.push(g),
    syncAllowed: () => true,
    afterScan: async (r) => { log.push(`after:${r}`); },
    withProgress: async (_t, work) => work(),
    info: () => undefined,
    error: (m) => log.push(`error:${m}`),
    ...over,
  };
  return { p, log, grounding };
}

describe("runWorkspaceScan over a container", () => {
  it("regression: scans the folder and each checkout in turn, publishing the digest for the open folder only", async () => {
    const { p, log, grounding } = ports();
    await runWorkspaceScan(p, false);
    expect(log.filter((l) => l.startsWith("scan:"))).toEqual(["scan:/c", "scan:/c/api", "scan:/c/web"]);
    expect(log.filter((l) => l.startsWith("after:"))).toEqual(["after:/c"]);
    expect(log.filter((l) => l.startsWith("register:") || l.startsWith("index:"))).toEqual(["register:/c", "index:/c"]);
    expect(grounding).toHaveLength(1);
    expect(grounding[0]).toBe("map of /c\n\n## Repository api\nmap of /c/api\n\n## Repository web\nmap of /c/web");
  });

  it("regression: a failing repository scan is reported and does not stop the others", async () => {
    const { p, log, grounding } = ports({
      root: () => "/c-fail",
      scan: vi.fn(async (r: string) => {
        if (r === "/c/api") throw new Error("boom");
        log2.push(r);
        return { grounding: `map of ${r}`, manifests: [], overview: "" };
      }),
    });
    const log2: string[] = [];
    await runWorkspaceScan(p, false);
    expect(log2).toEqual(["/c", "/c/web"]);
    expect(log.some((l) => l.startsWith("error:") && l.includes("api"))).toBe(true);
    expect(grounding[0]).toContain("## Repository web");
    expect(grounding[0]).not.toContain("## Repository api");
  });

  it("regression: a single scope keeps today's grounding string", async () => {
    const { p, grounding } = ports({ root: () => "/solo", scopes: async () => [{ root: "/solo", rel: "", kind: "folder" }] });
    await runWorkspaceScan(p, false);
    expect(grounding).toEqual(["map of /solo"]);
  });
});
