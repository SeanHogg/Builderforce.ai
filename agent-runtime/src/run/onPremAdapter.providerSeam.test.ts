/**
 * `runOnPremAgent`'s bench event seam (unset in production): `decorateEvents` observes the run's event sink before the run binds
 * it. The `decorateProvider` seam's cases are in `onPremAdapter.test.ts` ("runOnPremAgent — provider seam").
 */
import { describe, expect, it, vi } from "vitest";
import type { ModelCompletion, ModelRequest, ModelTransport, RunEvent } from "@builderforce/agent-run";
import type { CapabilityProvider } from "@builderforce/agent-tools";
import { runOnPremAgent, type OnPremRunParams } from "./onPremAdapter.js";

const READ: ModelCompletion = { content: "", toolCalls: [{ id: "r1", name: "read_file", arguments: '{"path":"a.ts"}' }] };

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

const workspace = (): CapabilityProvider => ({
  capabilities: new Set(["repo.read"]),
  repoRead: {
    listFiles: async () => ({ ok: true, paths: [] }),
    readFile: async (path: string) => ({ ok: true, path, content: "x" }),
    searchCode: async (query: string) => ({ ok: true, query, total: 0, matches: [] }),
  },
});

const sinks = () => ({ onAssistantText: vi.fn(), onToolUse: vi.fn(), onResult: vi.fn(), onSteerApplied: vi.fn(), onOutcome: vi.fn() });

const base = (transport: ModelTransport, capabilities: CapabilityProvider = workspace()): OnPremRunParams => ({
  prompt: "Read a.ts.", cwd: "/work/ticket", anthropicBaseUrl: "https://gw/llm", gatewayAuthKey: "k", transport, capabilities,
});

describe("runOnPremAgent — event seam", () => {
  it("regression: decorateEvents observes every event the run emits, the dispatched calls included, and the relay's sink still gets them", async () => {
    const observed: RunEvent[] = [];
    const steered = sinks();
    const result = await runOnPremAgent(
      {
        ...base(scripted([READ, { content: "read" }], [])),
        decorateEvents: (events) => ({ ...events, emit: (event, meta) => { observed.push(event); return events.emit(event, meta); } }),
      },
      steered,
    );
    expect(result).toEqual({ ok: true, text: "read" });
    expect(observed).toContainEqual(expect.objectContaining({ kind: "tool.dispatched", tool: "read_file", ok: true }));
  });
});
