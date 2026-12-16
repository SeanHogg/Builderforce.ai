/** `childRunner`'s per-spawn model seam (`childTransport`): production children run on the owner's model; a seam gives each its own. */
import { describe, expect, it, vi } from "vitest";
import type { ModelTransport, RunPolicy } from "@builderforce/agent-run";
import type { Capability, CapabilityProvider } from "@builderforce/agent-tools";
import { childRunner } from "./onPremSubagents.js";
import type { OnPremRunSinks } from "./onPremEvents.js";

const POLICY: RunPolicy = {
  entryPoint: "on-prem",
  toolScope: "ticket",
  role: "code",
  levers: [],
  budgets: {},
  inference: "hybrid",
  verify: "declared-checks",
  signoff: { roleKey: "reviewer" },
  approvalGates: [],
  delegation: { requested: false, readsBeforeNudge: 6 },
};
const CAPS: CapabilityProvider = { capabilities: new Set<Capability>(["repo.read"]) };
const HUMAN = { ask: async () => ({ kind: "paused" as const }) };
const quiet = (): OnPremRunSinks => ({ onAssistantText: vi.fn(), onToolUse: vi.fn(), onResult: vi.fn() });

/** A model that answers with its own name, and counts the turns it was asked. */
function named(name: string, asked: string[]): ModelTransport {
  return { complete: async () => { asked.push(name); return { content: `${name} answered` }; } };
}

describe("childRunner — the per-spawn model seam", () => {
  it("regression: with no seam (production) every child runs on the owner's transport", async () => {
    const asked: string[] = [];
    const spawn = childRunner({ model: named("owner", asked), capabilities: CAPS, human: HUMAN, policy: POLICY, sinks: quiet(), parentRunId: "42" });
    await spawn({ label: "a", task: "do a" });
    await spawn({ label: "b", task: "do b" });
    expect(asked.length).toBeGreaterThanOrEqual(2);
    expect(new Set(asked)).toEqual(new Set(["owner"]));
  });

  it("regression: a seam gives each spawn its own transport, by spawn index, handed the owner's", async () => {
    const asked: string[] = [];
    const owner = named("owner", asked);
    const parents: ModelTransport[] = [];
    const spawn = childRunner({
      model: owner,
      childTransport: (n, parent) => { parents.push(parent); return named(`child:${n}`, asked); },
      capabilities: CAPS, human: HUMAN, policy: POLICY, sinks: quiet(), parentRunId: "42",
    });
    const first = await spawn({ label: "a", task: "do a" });
    const second = await spawn({ label: "b", task: "do b" });
    expect(first).toMatchObject({ ok: true, output: "child:0 answered" });
    expect(second).toMatchObject({ ok: true, output: "child:1 answered" });
    expect(asked).not.toContain("owner");
    expect(parents).toEqual([owner, owner]);
  });

  it("regression: a spawn spawnChild refuses takes no child index: the next valid spawn is still child 0", async () => {
    const asked: string[] = [];
    const seam = vi.fn((n: number) => named(`child:${n}`, asked));
    const spawn = childRunner({ model: named("owner", asked), childTransport: seam, capabilities: CAPS, human: HUMAN, policy: POLICY, sinks: quiet(), parentRunId: "42" });
    await expect(spawn({ label: "empty", task: "   " })).rejects.toThrow(/task are required/);
    expect(seam).not.toHaveBeenCalled();
    expect(await spawn({ label: "a", task: "do a" })).toMatchObject({ ok: true, output: "child:0 answered" });
  });
});
