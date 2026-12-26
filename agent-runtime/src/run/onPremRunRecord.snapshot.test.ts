import type { CapabilityProvider, RunKnowledgeLog } from "@builderforce/agent-tools";
import { RunKnowledgeRecorder } from "@builderforce/agent-tools";
import type { ModelCompletion, ModelTransport, RunState } from "@builderforce/agent-run";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkpointSnapshot } from "../../../packages/agent-run/src/runState.js";
import { runOnPremAgent } from "./onPremAdapter.js";

/**
 * regression: the on-prem owner run reads its knowledge record off the outcome's state, not off the last state its store was handed.
 * Its store now keeps nothing (`durable: false`), so a multi-step owner run takes ONE checkpoint (the terminal settle's) instead of
 * one per step. The record onRunRecord receives is the same memory that terminal checkpoint holds, which is what it received before.
 * A run that stops at its step budget (a yielded outcome, no checkpoint at all) still delivers its record.
 */

vi.mock("../../../packages/agent-run/src/runState.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../packages/agent-run/src/runState.js")>();
  return { ...actual, checkpointSnapshot: vi.fn(actual.checkpointSnapshot) };
});

const snapshots = vi.mocked(checkpointSnapshot);
const ROOT = "/work/ticket";

const toolUse = (id: string, name: string, input: Record<string, unknown>): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(input) }] });

const scriptedModel = (script: ModelCompletion[]): ModelTransport & { calls: () => number } => {
  let call = 0;
  return { complete: async () => script[call++] ?? { content: "" }, calls: () => call };
};

const workspace = (): CapabilityProvider => ({
  capabilities: new Set(["repo.read", "repo.edit", "repo.write"]),
  repoRead: {
    listFiles: async () => ({ ok: true, paths: [] }),
    readFile: async (path: string) => ({ ok: true, path, content: "x" }),
    searchCode: async (query: string) => ({ ok: true, query, total: 0, matches: [] }),
  },
  repoWrite: {
    writeFile: async () => ({ ok: true, change: "created" }),
    editFile: async () => ({ ok: true, change: "modified", replaced: 1 }),
    deleteFile: async () => ({ ok: true, deleted: true }),
  },
});

const sinks = () => ({ onAssistantText: vi.fn(), onToolUse: vi.fn(), onResult: vi.fn() });

/** Six reads, then the answer: a seven-turn owner run that crosses six tick boundaries. */
const SCRIPT = (): ModelCompletion[] => [
  ...Array.from({ length: 6 }, (_, i) => toolUse(`r${i}`, "read_file", { path: `${ROOT}/api/src/run/f${i}.ts` })),
  { content: "done" },
];

async function ownerRun(maxSteps?: number) {
  const model = scriptedModel(SCRIPT());
  let record: RunKnowledgeLog | undefined;
  const out = await runOnPremAgent(
    {
      prompt: "map the run loop",
      cwd: ROOT,
      anthropicBaseUrl: "https://gw/llm",
      gatewayAuthKey: "k",
      transport: model,
      capabilities: workspace(),
      ...(maxSteps !== undefined ? { maxSteps } : {}),
      onRunRecord: (r) => { record = r; },
    },
    sinks(),
  );
  return { out, record, turns: model.calls() };
}

// Braces: a function returned from `beforeEach` is run as its cleanup, and `mockClear` returns the mock itself.
beforeEach(() => { snapshots.mockClear(); });

describe("runOnPremAgent — one checkpoint per owner run", () => {
  it("regression: a multi-step owner run takes 1 snapshot, and onRunRecord gets the memory that snapshot holds", async () => {
    const { out, record, turns } = await ownerRun();
    expect(out.ok).toBe(true);
    expect(turns).toBeGreaterThan(1);
    // Before: one snapshot per settle (`turns` of them). Now: the terminal settle's only.
    expect(snapshots).toHaveBeenCalledTimes(1);
    const terminal = snapshots.mock.results[0]!.value as RunState;
    // The record is the same memory the store used to be handed last (the terminal checkpoint).
    expect(record).toBeDefined();
    const expected = RunKnowledgeRecorder.restore(terminal.memory);
    expect(record!.activity).toEqual(expected.activity);
    expect(record!.consolidate({ root: ROOT })).toEqual(expected.consolidate({ root: ROOT }));
    expect(record!.activity.prompt).toBe("map the run loop");
  });

  it("regression: a run that stops at its step budget still delivers its record, with no checkpoint taken", async () => {
    const { out, record } = await ownerRun(2);
    expect(out.yielded).toBe(true);
    // A yield is not the run's end: a store that keeps nothing is handed no checkpoint for it.
    expect(snapshots).not.toHaveBeenCalled();
    expect(record).toBeDefined();
    expect(record!.activity.prompt).toBe("map the run loop");
  });
});
