import { describe, expect, it, vi } from "vitest";
import { openRun, type ContextSource, type RunPorts } from "../../src/index.js";
import { openingAnswer, prefetchContext } from "../../src/policy/context/openingAnswer.js";
import { turnContextBlock } from "../../src/turnContext.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const task = { ...TEST_TASK, prompt: "host instructions", request: "  show build status " };
const pack = { focus: [], facts: [], recall: ["Prior fact"] };
const answer = { result: { text: "Build passed" } };

function modelPorts(complete: RunPorts["model"]["complete"], operations: string[] = []): Omit<RunPorts, "context"> {
  return {
    model: { complete }, store: { load: () => undefined, save() {} },
    capabilities: { capabilities: new Set() },
    human: { ask: async () => ({ kind: "paused" }) },
    events: { emit() {}, workflow(m) { if (m.status === "completed" && m.operation) operations.push(m.operation); } },
  };
}

describe("shared opening gate", () => {
  it("regression: adopts only one real answer and records the gate as the source", async () => {
    const complete = vi.fn(async () => ({ content: "fallback" }));
    const operations: string[] = [];
    const requests: string[] = [];
    const adopted: boolean[] = [];
    const ports: RunPorts = {
      ...modelPorts(complete, operations),
      context: {
        pack: () => pack,
        async prefetch(request, hooks) {
          requests.push(request);
          adopted.push(await hooks.adopt({ result: { text: " " } }), await hooks.adopt(answer), await hooks.adopt(answer));
          return { tail: [] };
        },
      },
    };
    const outcome = await openRun({ task, policy: TEST_POLICY, ports });
    expect(requests).toEqual(["show build status"]);
    expect(adopted).toEqual([false, true, false]);
    expect(outcome).toMatchObject({ kind: "finished", output: "Build passed" });
    expect(complete).not.toHaveBeenCalled();
    expect(operations.filter(op => op.startsWith("answered_"))).toEqual(["answered_prefetch"]);
  });

  it("regression: explicit gate opt-out keeps a model-only session on its transport", async () => {
    const complete = vi.fn(async () => ({ content: "Model greeting" }));
    const result = await openRun({
      task: { ...TEST_TASK, prompt: "hi" }, policy: TEST_POLICY,
      ports: {
        ...modelPorts(complete),
        context: { pack: () => pack, prefetch: false },
      },
    });
    expect(complete).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ kind: "finished", output: "Model greeting" });
  });

  it("regression: saved facts survive serialization without repeating the action", async () => {
    const prefetch = vi.fn(async () => ({ tail: ["Build info"] }));
    const source = { pack: () => pack, prefetch };
    const initial = await prefetchContext(task, pack, source);
    const restored = await prefetchContext(task, JSON.parse(JSON.stringify(initial)), source);
    expect(prefetch).toHaveBeenCalledOnce();
    expect(turnContextBlock(restored, null, ["Ledger"])).toContain("Ledger\nBuild info");
    expect(turnContextBlock(pack, null)).not.toContain("Build info");
  });

  it("regression: inline images keep the request out of both text-only shortcuts", async () => {
    const prefetch = vi.fn(async () => null);
    const withImage: typeof TEST_TASK = { ...TEST_TASK, prompt: "hi", transcript: [
      { role: "user", content: "hi", parts: [{ type: "image", url: "data:image/png;base64,AA==" }] },
    ] };
    expect(await prefetchContext(withImage, pack, { pack: () => pack, prefetch })).toBe(pack);
    expect(prefetch).not.toHaveBeenCalled();
    expect(openingAnswer(withImage, pack)).toBeUndefined();
  });

  it("regression: Stop prevents late adoption, and gate failure keeps the original pack", async () => {
    const stop = new AbortController();
    let accepted: boolean | undefined;
    const source: ContextSource = {
      pack: () => pack,
      async prefetch(_, hooks) {
        stop.abort();
        accepted = await hooks.adopt(answer);
        return { tail: ["late"] };
      },
    };
    expect(await prefetchContext(task, pack, source, stop.signal)).toBe(pack);
    expect(accepted).toBe(false);
    expect(await prefetchContext(task, pack, { ...source, prefetch: async () => { throw Error("offline"); } })).toBe(pack);
  });
});
