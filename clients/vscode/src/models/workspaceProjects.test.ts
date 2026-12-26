import { describe, expect, it, vi } from "vitest";
import { RETRY_MS, createWorkspaceProjects } from "./workspaceProjects";

const settled = () => new Promise((resolve) => setImmediate(resolve));

function setup(read: (tenantId: number) => Promise<readonly number[]>) {
  const state = { tenantId: 7 as number | undefined, now: 0 };
  const reads = vi.fn(read);
  const report = vi.fn();
  const projects = createWorkspaceProjects({ tenantId: () => state.tenantId, read: reads, report, now: () => state.now });
  return { state, reads, report, projects };
}

describe("createWorkspaceProjects", () => {
  it("reads a workspace's projects once, and never answers for another one from them", async () => {
    const { state, reads, projects } = setup(async (tenantId) => (tenantId === 7 ? [12] : [13]));
    expect(projects.hasProject(12)).toBe(false);
    await settled();
    expect(projects.hasProject(12)).toBe(true);
    expect(projects.hasProject(13)).toBe(false);
    expect(reads).toHaveBeenCalledTimes(1);

    state.tenantId = 8;
    expect(projects.hasProject(12)).toBe(false);
    await settled();
    expect(projects.hasProject(12)).toBe(false);
    expect(projects.hasProject(13)).toBe(true);
  });

  it("a read that outlives a switch answers for nobody", async () => {
    const { state, projects } = setup(async (tenantId) => (tenantId === 7 ? [12] : []));
    projects.hasProject(12);
    state.tenantId = 8;
    projects.hasProject(12);
    await settled();
    expect(projects.hasProject(12)).toBe(false);
  });

  it("a failed read is reported and repeated only after the wait", async () => {
    let fail = true;
    const { state, reads, report, projects } = setup(async () => {
      if (fail) throw new Error("HTTP 503");
      return [12];
    });
    projects.hasProject(12);
    await settled();
    expect(report).toHaveBeenCalledWith(expect.stringContaining("HTTP 503"));
    projects.hasProject(12);
    expect(reads).toHaveBeenCalledTimes(1);
    fail = false;
    state.now = RETRY_MS;
    projects.hasProject(12);
    await settled();
    expect(projects.hasProject(12)).toBe(true);
  });

  it("asks nothing while no workspace is known", () => {
    const { state, reads, projects } = setup(async () => [12]);
    state.tenantId = undefined;
    expect(projects.hasProject(12)).toBe(false);
    expect(reads).not.toHaveBeenCalled();
  });
});
