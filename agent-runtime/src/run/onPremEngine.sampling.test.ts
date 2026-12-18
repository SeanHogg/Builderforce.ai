/** The on-prem engine forwards the server's operator sampling to the run it starts (pipeline-bench D4, B1); it decides nothing. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ params: [] as Array<Record<string, unknown>> }));
vi.mock("./onPremAdapter.js", () => ({
  runOnPremAgent: async (params: Record<string, unknown>) => {
    h.params.push(params);
    return { ok: true, text: "done" };
  },
}));

import { OnPremAgentEngine } from "./onPremEngine.js";

const engine = () =>
  new OnPremAgentEngine({ cwd: "/w", anthropicBaseUrl: "http://gw/llm", gatewayAuthKey: "k", abortController: new AbortController(), sinks: {} as never });

beforeEach(() => { h.params.length = 0; });

describe("OnPremAgentEngine sampling", () => {
  it("regression: the server's operator sampling reaches the on-prem run as it was decided", async () => {
    await engine().run({ systemPrompt: "", userContent: "fix", model: "tenant_model:warm", sampling: { topP: 0.8 } });
    expect(h.params[0]?.sampling).toEqual({ topP: 0.8 });
  });

  it("no sampling on the input sends none to the run", async () => {
    await engine().run({ systemPrompt: "", userContent: "fix", model: "m" });
    expect(h.params[0]).not.toHaveProperty("sampling");
  });

  it("regression: the server's tenant-model directives reach the on-prem run beside its system prompt (DEFER-G033)", async () => {
    await engine().run({ systemPrompt: "You review handlers.", userContent: "fix", directives: "Answer in French." });
    expect(h.params[0]).toMatchObject({ directives: "Answer in French.", appendSystemPrompt: "You review handlers." });
  });

  it("no directives on the input sends none to the run", async () => {
    await engine().run({ systemPrompt: "", userContent: "fix", model: "m" });
    expect(h.params[0]).not.toHaveProperty("directives");
  });
});
