/**
 * The run host's code-health route: the fix turn rides `BrainRunRequest.codeHealth` (the finish policy's ONE route), never the
 * run's `onStop`, which carries the workspace's hooks only. Top-level runs only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ requests: [] as Array<Record<string, unknown>> }));

vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@seanhogg/builderforce-brain-embedded")>();
  return {
    ...actual,
    startRun: (key: number, req: Record<string, unknown>) => {
      seen.requests.push(req);
      return actual.startRun(key, req as never);
    },
  };
});

const { MAX_CODE_HEALTH_ROUNDS } = await import("@builderforce/agent-run");
const { resetBrainRunStore } = await import("@seanhogg/builderforce-brain-embedded");
const { fakeGateway } = await import("../../harness/fakeGateway");
const { createBrainRunHost } = await import("./brainRunHost");
const { transientRunPersistence } = await import("../native/nativeRunStream");

beforeEach(() => {
  resetBrainRunStore();
  seen.requests.length = 0;
});

const noopHooks = { beforeTool: async () => null, afterTool: async (_n: string, _a: unknown, out: unknown) => out, onRunEnd: async () => undefined };

function hostWith(extra: Record<string, unknown>) {
  const gateway = fakeGateway([{ text: "Hi." }]);
  return createBrainRunHost({
    tools: async () => [],
    workspaceRoot: () => "/workspace",
    stream: async () => gateway.stream as never,
    persistence: transientRunPersistence(),
    evermind: () => undefined,
    labels: { blockedByPolicy: (r: string) => `blocked: ${r}` },
    ...extra,
  } as never);
}
const spec = (chatId: number, extra: Record<string, unknown> = {}) =>
  ({ chatId, systemPrompt: "You are the IDE agent.", userTurn: "hello", autoApprove: true, evermind: false, ...extra }) as never;

describe("run host code-health route", () => {
  it("regression: onStop carries only the workspace hooks; codeHealth is the request's own port for a top-level run", async () => {
    // A stop that always nudges: the finish policy caps it at MAX_CODE_HEALTH_ROUNDS, so the run still settles.
    const stop = vi.fn(async () => "fix these");
    const codeHealth = vi.fn((_root?: string, _runId?: string) => stop);
    const workspace = async () => "update README";
    const host = hostWith({
      directives: async () => ({ rules: "", hooks: { ...noopHooks, onStop: workspace } }),
      codeHealth,
    });
    await host.start(spec(7300), "run-ch-1");
    expect(codeHealth).toHaveBeenCalledWith("/workspace", "run-ch-1");
    expect(seen.requests[0]?.onStop).toBe(workspace);
    expect(seen.requests[0]?.codeHealth).toBe(stop);
    expect(stop.mock.calls.length).toBeLessThanOrEqual(MAX_CODE_HEALTH_ROUNDS);
  });

  it("regression: with code health alone there is no onStop", async () => {
    const host = hostWith({ codeHealth: () => async () => null });
    await host.start(spec(7301), "run-ch-2");
    expect(seen.requests[0]).not.toHaveProperty("onStop");
    expect(seen.requests[0]).toHaveProperty("codeHealth");
  });

  it("regression: the workspace hooks.json stop nudge still fires before the finish-policy code-health route", async () => {
    const order: string[] = [];
    let nudged = false;
    const workspace = async () => {
      order.push("workspace");
      if (nudged) return null;
      nudged = true;
      return "update README";
    };
    const stop = vi.fn(async () => { order.push("codeHealth"); return null; });
    const writeFile = {
      name: "write_file", description: "write", parameters: { type: "object", properties: {} }, mutating: true,
      async execute() { return JSON.stringify({ ok: true }); },
    };
    const gateway = fakeGateway((ctx) => (ctx.turn === 0 ? { toolCalls: [{ name: "write_file", args: { path: "src/a.ts", content: "x" } }] } : { text: `Done ${ctx.turn}.` }));
    const host = createBrainRunHost({
      tools: async () => [writeFile],
      workspaceRoot: () => "/workspace",
      stream: async () => gateway.stream as never,
      persistence: transientRunPersistence(),
      evermind: () => undefined,
      labels: { blockedByPolicy: (r: string) => `blocked: ${r}` },
      directives: async () => ({ rules: "", hooks: { ...noopHooks, onStop: workspace } }),
      codeHealth: () => stop,
    } as never);
    await host.start(spec(7303, { userTurn: "Explain this project" }), "run-ch-4");
    expect(order).toContain("workspace");
    expect(order).toContain("codeHealth");
    expect(order.indexOf("workspace")).toBeLessThan(order.indexOf("codeHealth"));
  });

  it("regression: a sub-agent gets no code-health port", async () => {
    const codeHealth = vi.fn(() => async () => null);
    const host = hostWith({ codeHealth });
    await host.start(spec(7302, { child: { lineage: {} } }), "run-ch-3");
    expect(codeHealth).not.toHaveBeenCalled();
    expect(seen.requests[0]).not.toHaveProperty("codeHealth");
  });
});
