/**
 * "Not in the list" means "not this workspace's" only once the list was read for it (`readFor`): what a synced row
 * may be told is decided on that, once.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { TENANT_ARTIFACTS_PATH, createTenantModelRows, installTenantModelRows } from "./tenantModelRows";
import { installEditorWorkspace, workspaceModelOwner, workspaceModelsRead } from "./workspaceModelOwner";
import { createWorkspaceProjects } from "./workspaceProjects";

const ARTIFACT = { id: "own1", format: "gguf", manifest: { files: [{ path: "model.gguf", bytes: 6 }] } };
const MODEL = { slug: "support", name: "Support", artifactId: "own1" };

function setup() {
  const api = { artifacts: { artifacts: [ARTIFACT] } as unknown, models: { models: [MODEL] } as unknown, tenantId: 8 as number | undefined };
  const fetchJson = vi.fn(async (path: string) => (path === TENANT_ARTIFACTS_PATH ? api.artifacts : api.models));
  const rows = createTenantModelRows({ fetchJson: fetchJson as never, status: async () => "absent", tenantId: () => api.tenantId, report: vi.fn() });
  return { api, fetchJson, rows };
}

const undo: Array<() => void> = [];
afterEach(() => { for (const off of undo.splice(0)) off(); });

describe("the workspace the tenant rows were read for", () => {
  it("regression: no answer is never cached as an empty list, and says nothing was read", async () => {
    const { api, fetchJson, rows } = setup();
    const listing = api.artifacts;
    api.artifacts = undefined;
    expect(await rows.refresh()).toBe(false);
    expect(rows.readFor()).toBeUndefined();
    api.artifacts = listing;
    // Not five minutes later: the next refresh asks again.
    expect(await rows.refresh()).toBe(true);
    expect(rows.readFor()).toBe(8);
    expect(fetchJson).toHaveBeenCalledTimes(4);
    // An answer in hand outlives a later read that gets none.
    api.artifacts = undefined;
    await rows.refresh(true);
    expect(rows.rows()).toHaveLength(1);
    expect(rows.readFor()).toBe(8);
  });

  it("regression: a listing without the registered models is shown but is not the whole answer", async () => {
    const { api, fetchJson, rows } = setup();
    const models = api.models;
    api.models = undefined;
    await rows.refresh();
    expect(rows.rows()).toHaveLength(1);
    expect(rows.readFor()).toBeUndefined();
    api.models = models;
    await rows.refresh();
    expect(fetchJson).toHaveBeenCalledTimes(4);
    expect(rows.readFor()).toBe(8);
    // What was known of them stays known.
    api.models = undefined;
    await rows.refresh(true);
    expect(rows.registered().refs.has("tenant_model:support")).toBe(true);
  });

  it("a reset forgets it, and a read that outlives the reset does not bring it back", async () => {
    const { api, rows } = setup();
    await rows.refresh();
    const late = rows.refresh(true);
    rows.reset();
    api.tenantId = 9;
    await late;
    expect(rows.readFor()).toBeUndefined();
  });
});

describe("workspaceModelsRead", () => {
  it("is asked of the workspace in use, and for a project's ref of its projects too", async () => {
    const { rows } = setup();
    let inUse = 8;
    let projectsRead = false;
    undo.push(installTenantModelRows(rows), installEditorWorkspace({ tenantId: () => inUse, hasProject: () => false, projectsRead: () => projectsRead }));
    expect(workspaceModelsRead("tenant_model:x")).toBe(false);
    await rows.refresh();
    expect(workspaceModelsRead("tenant_model:x")).toBe(true);
    expect(workspaceModelsRead("project_evermind:4")).toBe(false);
    projectsRead = true;
    expect(workspaceModelsRead("project_evermind:4")).toBe(true);
    inUse = 9;
    expect(workspaceModelsRead("tenant_model:x")).toBe(false);
  });

  it("regression: the workspace's own model is its own under every spelling an engine serves it by", async () => {
    const { rows } = setup();
    undo.push(installTenantModelRows(rows), installEditorWorkspace({ tenantId: () => 8, hasProject: () => false }));
    await rows.refresh();
    for (const ref of ["local/bfi/tenant-own1", "local/bfi-serve/tenant/own1", "local/synapse/tenant/own1", "local/ollama/tenant/own1"]) {
      expect(workspaceModelOwner(ref)).toBe("own");
      expect(workspaceModelOwner(ref.replace("own1", "other1"))).toBe("unknown");
    }
  });
});

describe("createWorkspaceProjects", () => {
  it("regression: says whether its answer is in yet, for the workspace in use", async () => {
    let tenantId = 7;
    let fail = true;
    let at = 0;
    const projects = createWorkspaceProjects({
      tenantId: () => tenantId, now: () => at, report: vi.fn(),
      read: async () => { if (fail) throw new Error("offline"); return [12]; },
    });
    projects.hasProject(12);
    await vi.waitFor(() => expect(projects.isRead()).toBe(false));
    fail = false;
    at = 60_000;
    projects.hasProject(12);
    await vi.waitFor(() => expect(projects.isRead()).toBe(true));
    tenantId = 8;
    expect(projects.isRead()).toBe(false);
  });
});
