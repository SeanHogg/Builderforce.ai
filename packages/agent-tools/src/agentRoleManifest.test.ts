import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkInvocation, loadAgentRoleManifest, type AgentRoleManifestV1, type ParentGrantPolicy } from "./agentRoleManifest.js";

const KNOWN_TOOLS: ReadonlySet<string> = new Set(["read_file", "write_file", "run_command", "spawn_agent"]);

const PARENT: ParentGrantPolicy = {
  tools: new Set(["read_file", "write_file", "run_command"]),
  resources: { maxTurns: 20, maxCostUsd: 5, maxChildren: 3, maxDepth: 3 },
  depth: 1,
};

const ctx = { knownTools: KNOWN_TOOLS, parent: PARENT };

function valid(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    manifestVersion: 1,
    id: "reviewer",
    role: "review",
    model: { id: "model-a", reasoning: "high", fallback: ["model-b"] },
    tools: ["read_file", "run_command"],
    resources: { maxTurns: 10, maxCostUsd: 2, maxChildren: 1, maxDepth: 3 },
    ...overrides,
  };
}

function load(raw: unknown, parent: ParentGrantPolicy = PARENT) {
  return loadAgentRoleManifest(raw, { knownTools: KNOWN_TOOLS, parent });
}

function codes(raw: unknown, parent: ParentGrantPolicy = PARENT): string[] {
  const r = load(raw, parent);
  return r.ok ? [] : r.errors.map((e) => e.code);
}

function loaded(raw: unknown): AgentRoleManifestV1 {
  const r = loadAgentRoleManifest(raw, ctx);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
}

describe("loadAgentRoleManifest", () => {
  it("loads a valid v1 manifest", () => {
    expect(load(valid())).toEqual({
      ok: true,
      manifest: {
        manifestVersion: 1,
        id: "reviewer",
        role: "review",
        model: { id: "model-a", reasoning: "high", fallback: ["model-b"] },
        tools: ["read_file", "run_command"],
        resources: { maxTurns: 10, maxCostUsd: 2, maxChildren: 1, maxDepth: 3 },
      },
    });
  });

  it("refuses an unknown manifest version", () => {
    expect(codes(valid({ manifestVersion: 2 }))).toEqual(["unknown_version"]);
  });

  it("refuses a role outside the model-role vocabulary", () => {
    expect(codes(valid({ role: "boss" }))).toEqual(["invalid_role"]);
  });

  it("refuses an unknown tool", () => {
    const r = load(valid({ tools: ["read_file", "teleport"] }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual([expect.objectContaining({ code: "unknown_tool", path: "tools[1]" })]);
  });

  it("refuses a tool the parent was not granted", () => {
    expect(codes(valid({ tools: ["spawn_agent"] }))).toEqual(["grant_exceeds_parent"]);
  });

  it("refuses a cost ceiling above the parent's rather than narrowing it", () => {
    const r = load(valid({ resources: { maxCostUsd: 6 } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual([expect.objectContaining({ code: "grant_exceeds_parent", path: "resources.maxCostUsd" })]);
  });

  it("refuses a child past the parent's depth ceiling", () => {
    const r = load(valid({ resources: {} }), { ...PARENT, depth: 3 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual([expect.objectContaining({ code: "grant_exceeds_parent", path: "resources.maxDepth" })]);
  });

  it("inherits an omitted limit from the parent", () => {
    expect(loaded(valid({ resources: { maxTurns: 4 } })).resources).toEqual({ maxTurns: 4, maxCostUsd: 5, maxChildren: 3, maxDepth: 3 });
  });

  it("collects every error, not just the first", () => {
    expect(codes(valid({ manifestVersion: 9, role: "boss", tools: ["teleport"], resources: { maxTurns: 99 } }))).toEqual([
      "unknown_version",
      "invalid_role",
      "unknown_tool",
      "grant_exceeds_parent",
    ]);
  });

  it("ignores unknown extra keys", () => {
    const m = loaded(valid({ colour: "blue" }));
    expect(m).not.toHaveProperty("colour");
    expect(m.id).toBe("reviewer");
  });

  it("deduplicates repeated tools", () => {
    expect(loaded(valid({ tools: ["read_file", "read_file", "run_command"] })).tools).toEqual(["read_file", "run_command"]);
  });

  it("refuses Infinity, NaN and negative limits as invalid shape", () => {
    const r = load(valid({ resources: { maxTurns: Infinity, maxCostUsd: -1, maxChildren: Number.NaN } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => [e.code, e.path])).toEqual([
      ["invalid_shape", "resources.maxTurns"],
      ["invalid_shape", "resources.maxCostUsd"],
      ["invalid_shape", "resources.maxChildren"],
    ]);
  });
});

describe("checkInvocation", () => {
  const manifest = loaded(valid());

  it("refuses a role mismatch", () => {
    expect(checkInvocation(manifest, { role: "code" })?.code).toBe("role_mismatch");
  });

  it("refuses a tool the manifest does not grant", () => {
    expect(checkInvocation(manifest, { role: "review", tool: "write_file" })?.code).toBe("tool_not_granted");
  });

  it("refuses a model outside id and fallback", () => {
    expect(checkInvocation(manifest, { role: "review", modelId: "model-z" })?.code).toBe("model_not_allowed");
    expect(checkInvocation(manifest, { role: "review", modelId: "model-b" })).toBeNull();
  });

  it("refuses usage over a limit", () => {
    expect(checkInvocation(manifest, { role: "review", usage: { maxCostUsd: 2.5 } })?.code).toBe("resource_exceeded");
  });

  it("allows a valid invocation", () => {
    expect(checkInvocation(manifest, { role: "review", tool: "read_file", modelId: "model-a", usage: { maxTurns: 10, maxCostUsd: 1 } })).toBeNull();
  });
});

describe("agentRoleManifest portability", () => {
  it("uses no host globals", () => {
    const source = readFileSync(new URL("./agentRoleManifest.ts", import.meta.url), "utf8");
    for (const banned of ["globalThis.window", "window.", "process.", "require("]) {
      expect(source).not.toContain(banned);
    }
  });
});
