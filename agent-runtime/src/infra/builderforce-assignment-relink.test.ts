/** A gateway still running as the host it started as must not write that host's workspace over the one `connect` linked since. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadProjectContext, saveProjectContext } from "../builderforce/project-context.js";
import type { ProjectContext } from "../builderforce/types.js";
import { syncAssignmentContext } from "./builderforce-assignment-sync.js";
import { isSameHost, mergeBuilderforceContext } from "./builderforce-context.js";

let dir = "";
const answer = { agentHost: { id: 7, tenantId: 33 }, primaryProject: { id: 12, key: "OLD", name: "Old" }, projects: [], syncedAt: "2026-01-01T00:00:00.000Z" };

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-relink-"));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(answer), { status: 200 })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const linkedAs = (instanceId: unknown) =>
  saveProjectContext(dir, { builderforce: { instanceId, tenantId: 40, projectId: "50", url: "https://new.test" } } as ProjectContext);
const syncAs7 = () => syncAssignmentContext({ baseUrl: "https://bf.test", apiKey: "key-a", agentNodeId: "7", workspaceDir: dir, reason: "test" });

describe("a workspace linked as another host since the gateway started", () => {
  it("regression: keeps its workspace, project and address", async () => {
    await linkedAs("8");
    const before = (await loadProjectContext(dir))!.builderforce;
    await syncAs7();
    expect((await loadProjectContext(dir))!.builderforce).toEqual(before);
  });

  it("the same host's answer is still written, also where the file spells its id as a number", async () => {
    for (const id of ["7", 7]) {
      await linkedAs(id);
      await syncAs7();
      expect((await loadProjectContext(dir))!.builderforce).toMatchObject({ tenantId: 33, projectId: "12" });
    }
  });

  it("nothing linked is no host", () => {
    expect(isSameHost(null, "7")).toBe(false);
    expect(isSameHost(undefined, "undefined")).toBe(false);
  });
});

describe("mergeBuilderforceContext", () => {
  it("regression: a machine field the host did not read keeps its known value; a tunnel it did not find is gone", () => {
    const { machineProfile } = mergeBuilderforceContext({
      existing: { instanceId: "7", machineProfile: { relayPort: 4100, machineName: "old", tunnelUrl: "https://gone.test", tunnelStatus: "connected" } },
      assignmentContext: {},
      fallback: { instanceId: "7", url: "https://bf.test" },
      machineProfile: { machineName: "new", relayPort: undefined, tunnelUrl: undefined, tunnelStatus: "none" },
    } as unknown as Parameters<typeof mergeBuilderforceContext>[0]);
    expect(machineProfile).toMatchObject({ relayPort: 4100, machineName: "new", tunnelStatus: "none" });
    expect(machineProfile!.tunnelUrl).toBeUndefined();
  });
});
