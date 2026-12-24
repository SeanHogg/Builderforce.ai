import { expect, it } from "vitest";
import { openRun, type RunPorts, type RunState } from "../../src/index.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

it("prepares once per checkpoint tick on every host and saves independent checkpoints, including after a durable resume", async () => {
  const stages: string[] = [];
  const snapshots: RunState[] = [];
  let calls = 0;
  const ports: RunPorts = {
    model: { complete: async () => {
      const id = String(++calls);
      return calls > 3 ? { content: "Done." } : {
        content: "", toolCalls: [{ id, name: "write_file", arguments: JSON.stringify({ path: id + ".ts", content: id }) }],
      };
    } },
    capabilities: { capabilities: new Set() },
    store: { load: () => undefined, save: state => { snapshots.push(state); } },
    events: { emit: () => {}, workflow: m => { if (m.status === "completed") stages.push(m.operation ?? m.stage); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed: true, verbatimText: true, schemas: () => schemas(["write_file"]),
      selection: { query: "", limit: 50, required: new Set() },
      execute: async () => ({ data: { ok: true } }),
    },
  };
  const input = { task: TEST_TASK, policy: TEST_POLICY, ports };
  const first = await openRun({ ...input, maxSteps: 2 });
  expect(first.kind).toBe("yielded");
  // Two in-process ticks: each restores and binds, exactly as a durable resume would.
  expect(stages.filter(s => s === "compose")).toHaveLength(2);
  const result = await openRun({ ...input, resume: structuredClone(first.state) });
  expect(result.kind).toBe("finished");
  // Four ticks in all (two per call): one start and one compose each.
  expect(stages.filter(s => s === "start")).toHaveLength(4);
  expect(stages.filter(s => s === "compose")).toHaveLength(4);
  expect(stages.filter(s => s === "context_pack")).toHaveLength(1);
  expect(stages.filter(s => s === "governance_check")).toHaveLength(3);
  expect(snapshots.map(s => s.telemetry?.toolCalls)).toEqual([1, 2, 3, 3]);
  expect(snapshots[0]!.messages.length).toBeLessThan(snapshots[1]!.messages.length);
  expect(snapshots[2]!.messages.length).toBeLessThan(snapshots[3]!.messages.length);
});
