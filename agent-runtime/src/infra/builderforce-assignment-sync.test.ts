/** What the server says about this host on a socket open reaches the context file and the running telemetry. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadProjectContext, saveProjectContext } from "../builderforce/project-context.js";
import type { ProjectContext } from "../builderforce/types.js";
import { syncAssignmentContext } from "./builderforce-assignment-sync.js";
import { BuilderforceRelayService } from "./builderforce-relay.js";
import { telemetryService } from "./workflow-telemetry.js";

const HOST = { baseUrl: "https://bf.test", apiKey: "key-a", agentNodeId: "7" };
let dir = "";
/** The API's answer (`agentHostRoutes.ts`): the host under `agentHost`, null for what it has no value for. */
const answer = {
  agentHost: {
    id: 7, slug: "h", name: "Host", tenantId: 33,
    machineProfile: { machineName: "OLD-NAME", machineIp: null, rootInstallDirectory: null, workspaceDirectory: "/old", gatewayPort: 1, relayPort: null, tunnelUrl: "https://gone.test", tunnelStatus: "connected", networkMetadata: null },
  },
  projects: [], primaryProject: null, syncedAt: "2026-01-01T00:00:00.000Z",
};
const fetchMock = vi.fn(async () => new Response(JSON.stringify(answer), { status: 200 }));

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-assign-"));
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("BUILDERFORCE_AGENTS_PUBLIC_TUNNEL_URL", undefined);
  await saveProjectContext(dir, { builderforce: { instanceId: "7", instanceName: "Mine", url: HOST.baseUrl } } as ProjectContext);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  telemetryService.init({ projectRoot: dir });
  rmSync(dir, { recursive: true, force: true });
});

const link = (over: { linkApiKey?: string; linkTenantId?: number } = {}) =>
  telemetryService.init({ projectRoot: dir, agentNodeId: "7", linkApiUrl: HOST.baseUrl, linkApiKey: HOST.apiKey, ...over });
const sync = () => syncAssignmentContext({ ...HOST, workspaceDir: dir, reason: "test" });

describe("syncAssignmentContext", () => {
  it("regression: the workspace id is written to the context file and told to the running telemetry", async () => {
    link();
    expect(telemetryService.linkedWorkspace().tenantId).toBeUndefined();
    await sync();
    expect(telemetryService.linkedWorkspace()).toEqual({ tenantId: 33 });
    expect((await loadProjectContext(dir))?.builderforce).toMatchObject({ tenantId: 33, instanceId: "7", instanceName: "Mine" });
  });

  it("regression: the relay's own sync does this", async () => {
    link();
    const relay = new BuilderforceRelayService({ ...HOST, workspaceDir: dir } as ConstructorParameters<typeof BuilderforceRelayService>[0]);
    await (relay as unknown as { syncAssignmentContext(reason: string): Promise<void> }).syncAssignmentContext("ws-open");
    expect(telemetryService.linkedWorkspace()).toEqual({ tenantId: 33 });
    expect((await loadProjectContext(dir))?.builderforce?.tenantId).toBe(33);
  });

  it("the server's answer replaces an id left by an earlier link", async () => {
    link({ linkTenantId: 5 });
    await sync();
    expect(telemetryService.linkedWorkspace()).toEqual({ tenantId: 33 });
  });

  it("telemetry that posts as another host keeps its own workspace", async () => {
    link({ linkApiKey: "key-b", linkTenantId: 5 });
    await sync();
    expect(telemetryService.linkedWorkspace()).toEqual({ tenantId: 5 });
  });

  it("the server's copy of the machine profile overrides nothing this host reads now, and writes no null", async () => {
    link();
    await sync();
    const profile = (await loadProjectContext(dir))!.builderforce!.machineProfile!;
    expect(profile.machineName).not.toBe("OLD-NAME");
    expect(profile).toMatchObject({ workspaceDirectory: dir, gatewayPort: 18789, tunnelStatus: "none" });
    expect(profile.tunnelUrl).toBeUndefined();
    expect(Object.values(profile)).not.toContain(null);
  });

  it("a refused read changes nothing", async () => {
    link({ linkTenantId: 5 });
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 503 }));
    await sync();
    expect(telemetryService.linkedWorkspace()).toEqual({ tenantId: 5 });
    expect((await loadProjectContext(dir))?.builderforce?.tenantId).toBeUndefined();
  });
});
