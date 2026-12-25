/**
 * regression: the env host's redacting store wrapper keeps the host store's durability. A host store that keeps nothing
 * (`durable: false`) is handed only the terminal checkpoint. A durable host store is still handed one at every settle, so a
 * later invocation can resume from it (`resume.ts`).
 */
import { describe, expect, it } from "vitest";
import type { ModelCompletion, RunState } from "@builderforce/agent-run";
import { createEnvAgentHost, type EnvAgentDeclaration } from "./createEnvAgentHost.js";

const AGENT: EnvAgentDeclaration = { id: "coordinator", role: "coordinator", tools: ["env.fs.list"] };

const SCRIPT: ModelCompletion[] = [
  { content: "", toolCalls: [{ id: "c1", name: "list_files", arguments: JSON.stringify({ path: "src" }) }] },
  { content: "Plan: nothing to change." },
];

async function runWith(durable: boolean) {
  const saves: RunState[] = [];
  let n = 0;
  const host = createEnvAgentHost({
    agents: [AGENT],
    model: { complete: async () => SCRIPT[n++] ?? { content: "Done." } },
    environment: () => ({ call: async () => ({ ok: true, result: { entries: [{ name: "src/a.ts", kind: "file" }] } }) }),
    store: () => ({ load: () => undefined, save: (state) => void saves.push(state), ...(durable ? {} : { durable: false as const }) }),
    human: { ask: async () => ({ kind: "paused" as const }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    events: { emit: () => undefined },
    newRunId: () => `run-${durable ? "durable" : "discarding"}`,
  });
  const { runId } = await host.start(AGENT.id, { task: "Plan the fix.", correlation: { environmentId: "env-1", runtimeId: "rt-1" } });
  const outcome = await host.settled(runId);
  return { outcome, saves, turns: n };
}

describe("createEnvAgentHost — store durability", () => {
  it("regression: a host store that keeps nothing gets only the terminal checkpoint", async () => {
    const { outcome, saves, turns } = await runWith(false);
    expect(outcome.kind).toBe("finished");
    expect(turns).toBe(2);
    expect(saves).toHaveLength(1);
    expect(saves[0]!.step).toBe(outcome.state.step);
  });

  it("regression: a durable host store still gets a checkpoint at every settle", async () => {
    // One tick, and so one settle, per model turn: the yielded one and the terminal one.
    const { outcome, saves, turns } = await runWith(true);
    expect(outcome.kind).toBe("finished");
    expect(turns).toBe(2);
    expect(saves).toHaveLength(turns);
    expect(saves.at(-1)!.step).toBe(outcome.state.step);
  });
});
