/**
 * The compaction summary's sampling (pipeline-bench D4): a summary is not one of the run's turns, so it samples as the ONE role
 * table's `utility` row — never the run's operator override, never a value the transport picks.
 */

import { describe, expect, it } from "vitest";
import type { ModelCompletion, ModelRequest, RunMessage, RunPorts } from "../../src/index.js";
import { compactionHook } from "../../src/policy/compaction/index.js";
import { ROLE_SAMPLING } from "../../src/policy/model/sampling.js";
import { policyCtx } from "../support/policyContext.js";

const BULK = "x".repeat(2_400);
const TRANSCRIPT: RunMessage[] = [
  { role: "system", content: "You operate the board." },
  { role: "user", content: "THE CURRENT TASK", task: true },
  { role: "assistant", content: BULK },
  { role: "assistant", content: BULK },
  { role: "assistant", content: BULK },
  { role: "user", content: "keep going" },
];

function recordingModel(asked: ModelRequest[]): RunPorts["model"] {
  const summary: ModelCompletion = { content: "A short memory of the earlier steps." };
  return { complete: async (request) => { asked.push(request); return summary; } };
}

describe("compaction summary sampling", () => {
  it("regression: the summary sends the role table's utility sampling", async () => {
    const asked: ModelRequest[] = [];
    const ctx = policyCtx({ policy: { budgets: { tokens: 1_200 } }, messages: TRANSCRIPT, ports: { model: recordingModel(asked), capabilities: { capabilities: new Set() } } });
    await compactionHook.compact(ctx);
    expect(asked[0]?.sampling).toEqual({ temperature: ROLE_SAMPLING.utility.temperature });
  });

  it("regression: the run's operator override does not reach the summary", async () => {
    const asked: ModelRequest[] = [];
    const ctx = policyCtx({
      policy: { budgets: { tokens: 1_200 }, sampling: { temperature: 0.9, topP: 0.5 } },
      messages: TRANSCRIPT,
      ports: { model: recordingModel(asked), capabilities: { capabilities: new Set() } },
    });
    await compactionHook.compact(ctx);
    expect(asked[0]?.sampling).toEqual({ temperature: ROLE_SAMPLING.utility.temperature });
  });
});
