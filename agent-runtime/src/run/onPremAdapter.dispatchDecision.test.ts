/**
 * The server's dispatch decision reaches the model, end to end through `runOnPremAgent` (pipeline-bench D4, SF2): a dispatch that
 * carries the operator's `sampling` and a strict pin (`modelStrict` + `model`) asks its first turn for that model strictly, sampling
 * as the operator decided. The transport is scripted; everything between the dispatch and the request is the real run.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ModelRequest, ModelTransport } from "@builderforce/agent-run";
import type { CapabilityProvider } from "@builderforce/agent-tools";
import { runOnPremAgent, type OnPremRunParams } from "./onPremAdapter.js";

/** Answers every turn with a plain reply, keeping a copy of what each turn asked. */
function answering(asked: ModelRequest[]): ModelTransport {
  return {
    complete: async (request) => {
      asked.push(JSON.parse(JSON.stringify(request)) as ModelRequest);
      return { content: "Done.", ...(request.model ? { model: request.model } : {}) };
    },
  };
}

const readOnly: CapabilityProvider = {
  capabilities: new Set(["repo.read"]),
  repoRead: {
    listFiles: async () => ({ ok: true, paths: [] }),
    readFile: async (path: string) => ({ ok: true, path, content: "x" }),
    searchCode: async (query: string) => ({ ok: true, query, total: 0, matches: [] }),
  },
};

const sinks = () => ({ onAssistantText: vi.fn(), onToolUse: vi.fn(), onResult: vi.fn(), onSteerApplied: vi.fn(), onOutcome: vi.fn() });

function dispatch(asked: ModelRequest[], decision: Pick<OnPremRunParams, "model" | "modelStrict" | "sampling" | "directives" | "appendSystemPrompt">): OnPremRunParams {
  return {
    prompt: "Explain the handler.",
    cwd: "/work/ticket",
    anthropicBaseUrl: "https://gw/llm",
    gatewayAuthKey: "k",
    transport: answering(asked),
    capabilities: readOnly,
    ...decision,
  };
}

describe("runOnPremAgent — the server's dispatch decision", () => {
  it("regression: a strict pin with operator sampling asks the first turn for that model, strictly, with that sampling", async () => {
    const asked: ModelRequest[] = [];
    await runOnPremAgent(dispatch(asked, { model: "tenant_model:warm", modelStrict: true, sampling: { temperature: 0.7, topP: 0.9 } }), sinks());
    expect(asked.length).toBeGreaterThan(0);
    expect(asked[0]).toMatchObject({ model: "tenant_model:warm", strict: true, sampling: { temperature: 0.7, topP: 0.9 } });
  });

  it("an operator topP alone sends no temperature: nucleus sampling only", async () => {
    const asked: ModelRequest[] = [];
    await runOnPremAgent(dispatch(asked, { model: "tenant_model:warm", modelStrict: true, sampling: { topP: 0.8 } }), sinks());
    expect(asked[0]?.sampling).toEqual({ topP: 0.8 });
  });

  it("regression: the server's tenant-model directives are put ahead of the system prompt the model receives (DEFER-G033)", async () => {
    const asked: ModelRequest[] = [];
    await runOnPremAgent(
      dispatch(asked, { directives: "Answer in French.", appendSystemPrompt: "You review handlers.", sampling: { temperature: 0.4 } }),
      sinks(),
    );
    const system = (asked[0]?.messages ?? []).filter((m) => m.role === "system").map((m) => m.content).join("\n");
    // Exactly the cloud's order (agent-run's `withModelDirectives`): the directives, a blank line, then the assigned block.
    expect(system).toContain("Answer in French.\n\nYou review handlers.");
    // No model reached the host, so none is asked strictly; the stamped sampling still applies.
    expect(asked[0]?.strict ?? false).toBe(false);
    expect(asked[0]?.sampling).toEqual({ temperature: 0.4 });
  });

  it("regression: directives with no assigned block still reach the system prompt (DEFER-G033)", async () => {
    const asked: ModelRequest[] = [];
    await runOnPremAgent(dispatch(asked, { directives: "Answer in French." }), sinks());
    expect((asked[0]?.messages ?? []).some((m) => m.role === "system" && m.content.includes("Answer in French."))).toBe(true);
  });

  it("regression: a sub-agent the run spawns gets the server's directives ahead of its system prompt, as a cloud child does (DEFER-G033)", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "onprem-directives-"));
    try {
      const SPAWN = { content: "", toolCalls: [{ id: "s1", name: "spawn_agent", arguments: '{"label":"look","task":"where is it?","role":"explore"}' }] };
      let ownerTurn = 0;
      const owner: ModelTransport = { complete: async () => (ownerTurn++ === 0 ? SPAWN : { content: "all done" }) };
      const childAsked: ModelRequest[] = [];
      // The real on-prem provider (no `capabilities` override) so `spawn_agent` reaches `childRunner`.
      await runOnPremAgent(
        { prompt: "Explain the handler.", cwd: dir, anthropicBaseUrl: "https://gw/llm", gatewayAuthKey: "k", transport: owner,
          childTransport: () => answering(childAsked), directives: "Answer in French.", appendSystemPrompt: "You review handlers." },
        sinks(),
      );
      const childSystem = (childAsked[0]?.messages ?? []).find((m) => m.role === "system")?.content ?? "";
      expect(childSystem.startsWith("Answer in French.\n\n")).toBe(true);
      expect(childSystem).toContain("You review handlers.");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("no directives leave the assigned block as the system prompt's persona", async () => {
    const asked: ModelRequest[] = [];
    await runOnPremAgent(dispatch(asked, { appendSystemPrompt: "You review handlers." }), sinks());
    const system = (asked[0]?.messages ?? []).filter((m) => m.role === "system").map((m) => m.content).join("\n");
    expect(system).toContain("You review handlers.");
    expect(system).not.toContain("Answer in French.");
  });

  it("a seed model with no decision is asked softly, sampling from the role table", async () => {
    const asked: ModelRequest[] = [];
    await runOnPremAgent(dispatch(asked, { model: "seed/m" }), sinks());
    expect(asked[0]?.strict ?? false).toBe(false);
    expect(asked[0]?.sampling?.temperature).toBeTypeOf("number");
  });
});
