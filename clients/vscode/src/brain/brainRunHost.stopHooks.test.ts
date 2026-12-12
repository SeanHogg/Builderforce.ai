/**
 * The run host composes its stop hooks: the workspace's `hooks.json` first, then (top-level runs only) the FIX TURN
 * (`runDelta/codeHealthStop.ts`). The host's own `startRun` call is observed (a pass-through wrapper: the run still executes).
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

const { resetBrainRunStore } = await import("@seanhogg/builderforce-brain-embedded");
const { fakeGateway } = await import("../../harness/fakeGateway");
const { createBrainRunHost } = await import("./brainRunHost");
const { transientRunPersistence } = await import("../native/nativeRunStream");

beforeEach(() => {
  resetBrainRunStore();
  seen.requests.length = 0;
});

const stopInput = { codeChanged: true, touchedFiles: ["src/a.ts"], requestText: "x", round: 0 };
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
const onStopOf = () => seen.requests[0]?.onStop as ((i: typeof stopInput) => Promise<string | null | undefined>) | undefined;

describe("run host stop-hook composition", () => {
  it("regression: the workspace hook is asked first, then code health, for a top-level run", async () => {
    const order: string[] = [];
    const codeHealthStop = vi.fn((_root?: string, _runId?: string) => async () => { order.push("health"); return "fix these"; });
    const host = hostWith({
      directives: async () => ({ rules: "", hooks: { ...noopHooks, onStop: async () => { order.push("workspace"); return null; } } }),
      codeHealthStop,
    });
    await host.start(spec(7200), "run-1");
    expect(codeHealthStop).toHaveBeenCalledWith("/workspace", "run-1");
    // The run itself already asked the composed hook while it ran: look at this one explicit ask only.
    order.length = 0;
    expect(await onStopOf()!(stopInput)).toBe("fix these");
    expect(order).toEqual(["workspace", "health"]);
  });

  it("regression: the workspace nudge wins and code health is not asked", async () => {
    const health = vi.fn(async () => "fix these");
    const host = hostWith({
      directives: async () => ({ rules: "", hooks: { ...noopHooks, onStop: async () => "update README" } }),
      codeHealthStop: () => health,
    });
    await host.start(spec(7201), "run-2");
    expect(await onStopOf()!(stopInput)).toBe("update README");
    expect(health).not.toHaveBeenCalled();
  });

  it("regression: a sub-agent gets no code-health hook", async () => {
    const codeHealthStop = vi.fn(() => async () => "fix these");
    const host = hostWith({ codeHealthStop });
    await host.start(spec(7202, { child: { lineage: {} } }), "run-3");
    expect(codeHealthStop).not.toHaveBeenCalled();
    expect(onStopOf()).toBeUndefined();
  });

  it("grounding is asked after code health, only when code health has nothing to fix", async () => {
    const order: string[] = [];
    const groundingStop = vi.fn((_root?: string) => async () => { order.push("grounding"); return "fix citations"; });
    const host = hostWith({ codeHealthStop: () => async () => { order.push("health"); return null; }, groundingStop });
    await host.start(spec(7205), "run-6");
    expect(groundingStop).toHaveBeenCalledWith("/workspace");
    order.length = 0;
    expect(await onStopOf()!(stopInput)).toBe("fix citations");
    expect(order).toEqual(["health", "grounding"]);
  });

  it("regression: a sub-agent gets no grounding hook", async () => {
    const groundingStop = vi.fn(() => async () => "fix citations");
    const host = hostWith({ groundingStop });
    await host.start(spec(7206, { child: { lineage: {} } }), "run-7");
    expect(groundingStop).not.toHaveBeenCalled();
    expect(onStopOf()).toBeUndefined();
  });

  it("regression: without the port, the workspace's hook alone is the run's stop hook", async () => {
    const workspace = async () => "update README";
    const host = hostWith({ directives: async () => ({ rules: "", hooks: { ...noopHooks, onStop: workspace } }) });
    await host.start(spec(7203), "run-4");
    expect(seen.requests[0]?.onStop).toBe(workspace);
  });

  it("regression: with neither hook there is no onStop", async () => {
    const host = hostWith({});
    await host.start(spec(7204), "run-5");
    expect(seen.requests[0]).not.toHaveProperty("onStop");
  });
});
