/**
 * The on-prem run's engineering-standards block (D8 §2.2): the owner reads it through `ownerRunSystemPrompt` when the tools it is
 * offered, after its policy gates, can change code; a sub-agent reads it once, by role, from `prepareChildStart`.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ModelCompletion, ModelRequest, ModelTransport } from "@builderforce/agent-run";
import { STANDARDS_SECTION_HEADING, type CapabilityProvider } from "@builderforce/agent-tools";
import { runOnPremAgent, type OnPremRunParams } from "./onPremAdapter.js";

/** A model that replays a script and records what it was asked. */
function scripted(script: ModelCompletion[], requests: ModelRequest[]): ModelTransport {
  let n = 0;
  return {
    complete: async (request) => {
      requests.push(JSON.parse(JSON.stringify(request)) as ModelRequest);
      const answer = script[n++];
      if (!answer) throw new Error("script exhausted");
      return answer;
    },
  };
}

const writable = (): CapabilityProvider => ({
  capabilities: new Set(["repo.read", "repo.write"]),
  repoRead: {
    listFiles: async () => ({ ok: true, paths: [] }),
    readFile: async (p: string) => ({ ok: true, path: p, content: "x" }),
    searchCode: async (query: string) => ({ ok: true, query, total: 0, matches: [] }),
  },
  repoWrite: { writeFile: async () => ({ ok: true }), editFile: async () => ({ ok: false }), deleteFile: async () => ({ ok: false }) },
});

const sinks = () => ({ onAssistantText: vi.fn(), onToolUse: vi.fn(), onResult: vi.fn(), onOutcome: vi.fn() });
const base = (transport: ModelTransport): OnPremRunParams => ({
  prompt: "Fix the bug.", cwd: "/work/ticket", anthropicBaseUrl: "https://gw/llm", gatewayAuthKey: "k", transport, appendSystemPrompt: "You are Ada.",
});

/** How many times the block opens in a request's system row. */
const blocks = (request: ModelRequest | undefined): number => String(request?.messages[0]?.content ?? "").split(STANDARDS_SECTION_HEADING).length - 1;

describe("runOnPremAgent — engineering standards", () => {
  it("regression: an owner offered the workspace writers carries the block exactly once", async () => {
    const requests: ModelRequest[] = [];
    await runOnPremAgent({ ...base(scripted([{ content: "ok" }], requests)), capabilities: writable() }, sinks());
    expect(blocks(requests[0])).toBe(1);
    expect(String(requests[0]?.messages[0]?.content)).toMatch(/^You are Ada\.\n\n/);
  });

  it("regression: an owner whose writers the policy gates withhold gets no block", async () => {
    const requests: ModelRequest[] = [];
    await runOnPremAgent(
      { ...base(scripted([{ content: "ok" }], requests)), capabilities: writable(), policyGates: [{ id: "read-only", sideEffect: "mutate", effect: "block" }] },
      sinks(),
    );
    expect(blocks(requests[0])).toBe(0);
  });

  it("regression: a code sub-agent reads the block once (by role), never doubled by the owner's", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "onprem-standards-"));
    try {
      const SPAWN: ModelCompletion = { content: "", toolCalls: [{ id: "s1", name: "spawn_agent", arguments: '{"label":"fix","task":"fix a.ts","role":"code"}' }], model: "fake-model" };
      const owner: ModelRequest[] = [];
      const child: ModelRequest[] = [];
      await runOnPremAgent(
        {
          ...base(scripted([SPAWN, { content: "all done", model: "fake-model" }], owner)),
          cwd: dir,
          childTransport: () => scripted([{ content: "fixed", model: "fake-model" }], child),
        },
        sinks(),
      );
      expect(blocks(owner[0])).toBe(1);
      expect(child.length).toBeGreaterThan(0);
      expect(blocks(child[0])).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
