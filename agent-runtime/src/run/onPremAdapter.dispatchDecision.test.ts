/**
 * The server's dispatch decision reaches the model, end to end through `runOnPremAgent` (pipeline-bench D4, SF2): a dispatch that
 * carries the operator's `sampling` and a strict pin (`modelStrict` + `model`) asks its first turn for that model strictly, sampling
 * as the operator decided. The transport is scripted; everything between the dispatch and the request is the real run.
 */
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

function dispatch(asked: ModelRequest[], decision: Pick<OnPremRunParams, "model" | "modelStrict" | "sampling">): OnPremRunParams {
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

  it("a seed model with no decision is asked softly, sampling from the role table", async () => {
    const asked: ModelRequest[] = [];
    await runOnPremAgent(dispatch(asked, { model: "seed/m" }), sinks());
    expect(asked[0]?.strict ?? false).toBe(false);
    expect(asked[0]?.sampling?.temperature).toBeTypeOf("number");
  });
});
