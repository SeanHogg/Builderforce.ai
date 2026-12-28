import { describe, expect, it, vi } from "vitest";
import { analyzeCodebaseTool, type CapabilityProvider } from "@builderforce/agent-tools";
import { advertiseName } from "@seanhogg/builderforce-mcp";
import { createWorkspaceMcpTools, SESSION_DELTA_DESCRIPTION, validateSessionDeltaArgs } from "@builderforce/agent-tools/workspace-mcp";

// `scopedTool` wraps the host's `repoRead` (it throws without one): a minimal stub, none of these tools read files.
const repoRead = { listFiles: async () => [], readFile: async () => "", searchCode: async () => [] };
const caps = { capabilities: new Set(), repoRead } as unknown as CapabilityProvider;
const resolve = () => ({ root: "/work/repo", caps });
const SESSION = advertiseName("workspace", "session_delta");
const ANALYZE = advertiseName("workspace", "analyze");
const SEARCH = advertiseName("workspace", "search");
const named = (tools: ReturnType<typeof createWorkspaceMcpTools>, name: string) => tools.find((t) => t.name === name);

describe("session_delta tool", () => {
  it("is absent without the host option and present with it", () => {
    expect(named(createWorkspaceMcpTools(resolve), SESSION)).toBeUndefined();
    expect(named(createWorkspaceMcpTools(resolve, { sessionDelta: async () => ({}) }), SESSION)).toBeDefined();
  });

  it("forwards the workspace root and the validated args, and returns the host's report", async () => {
    const sessionDelta = vi.fn(async () => ({ findings: [] }));
    const tool = named(createWorkspaceMcpTools(resolve, { sessionDelta }), SESSION)!;
    const out = await tool.run({ base: "main", paths: ["src/a.ts"], analyzers: false });
    expect(sessionDelta).toHaveBeenCalledWith("/work/repo", { base: "main", paths: ["src/a.ts"], analyzers: false });
    expect(out).toEqual({ findings: [] });
  });

  it("regression: a base starting with '-' is rejected before the host runs", async () => {
    const sessionDelta = vi.fn(async () => ({}));
    const tool = named(createWorkspaceMcpTools(resolve, { sessionDelta }), SESSION)!;
    await expect(tool.run({ base: "--output=/etc/passwd" })).rejects.toThrow(/base/);
    expect(sessionDelta).not.toHaveBeenCalled();
  });

  it("tells an agent when to call it, in under 400 characters", () => {
    expect(SESSION_DELTA_DESCRIPTION.length).toBeLessThan(400);
    expect(SESSION_DELTA_DESCRIPTION).toMatch(/after editing, before finishing/i);
  });
});

describe("validateSessionDeltaArgs", () => {
  it("accepts no args and the three args", () => {
    expect(validateSessionDeltaArgs({})).toEqual({});
    expect(validateSessionDeltaArgs({ base: "HEAD~1", paths: ["a"], analyzers: true })).toEqual({ base: "HEAD~1", paths: ["a"], analyzers: true });
  });

  it("rejects an over-long base, too many or non-string paths, and a non-boolean analyzers", () => {
    expect(() => validateSessionDeltaArgs({ base: "x".repeat(201) })).toThrow(/base/);
    expect(() => validateSessionDeltaArgs({ base: 5 })).toThrow(/base/);
    expect(() => validateSessionDeltaArgs({ paths: Array.from({ length: 501 }, () => "a") })).toThrow(/paths/);
    expect(() => validateSessionDeltaArgs({ paths: [1] })).toThrow(/paths/);
    expect(() => validateSessionDeltaArgs({ analyzers: "yes" })).toThrow(/analyzers/);
  });
});

describe("analyze tool", () => {
  const withAnalyze = () => createWorkspaceMcpTools(resolve, { analyzeCodebase: true });

  it("regression: is opt-in — a host that does not pass analyzeCodebase never advertises it", () => {
    expect(named(createWorkspaceMcpTools(resolve), ANALYZE)).toBeUndefined();
    expect(named(withAnalyze(), ANALYZE)).toBeDefined();
  });

  it("regression: is advertised as a write that the host approves (it spawns processes and writes .builderforce/code-analysis)", async () => {
    const tool = named(withAnalyze(), ANALYZE)!;
    expect(tool.effect).toBe("write");
    expect(await tool.approveWrite!({})).toBe(true);
    expect(named(withAnalyze(), SEARCH)!.effect).toBe("read");
  });

  it("regression: a workspace without the shell capability answers a clear error instead of crashing", async () => {
    const out = await named(withAnalyze(), ANALYZE)!.run({}) as { ok: boolean; error: string };
    expect(out.ok).toBe(false);
    expect(out.error).toMatch(/missing capability: .*shell/);
  });

  it("regression: returns the bounded summary, never the whole snapshot", async () => {
    const snapshot = { id: "s1", tools: [{ tool: "knip" }], nodes: [1, 2, 3], edges: [1], issues: [1, 2] };
    const execute = vi.spyOn(analyzeCodebaseTool, "execute").mockResolvedValue({ data: { snapshot } } as never);
    try {
      const shellCaps = { capabilities: new Set(["shell", "repo.read"]), repoRead } as unknown as CapabilityProvider;
      const out = await named(createWorkspaceMcpTools(() => ({ root: "/work/repo", caps: shellCaps }), { analyzeCodebase: true }), ANALYZE)!.run({});
      expect(out).toEqual({ ok: true, artifactSaved: true, snapshotId: "s1", tools: [{ tool: "knip" }], files: 3, dependencies: 1, findings: 2 });
    } finally {
      execute.mockRestore();
    }
  });
});
