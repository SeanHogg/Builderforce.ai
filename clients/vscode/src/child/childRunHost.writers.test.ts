import { describe, expect, it, vi } from "vitest";
import type { RunLineage } from "@seanhogg/builderforce-brain-embedded";

const served: Record<number, string[]> = {};
vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@seanhogg/builderforce-brain-embedded")>()),
  servedModelsOf: (key: number) => served[key] ?? [],
  stopRun: vi.fn(),
}));

import { drainRunSteering, queueRunSteering } from "@seanhogg/builderforce-brain-embedded";
import { createChildRunHost, type ChildRunHostDeps, type RunSpec } from "./childRunHost";
import type { ChildRuns } from "./childRuns";

const OWNER = { key: 7, rootChatId: 7, name: "Ada", depth: 0 };
const OWNER_SPEC = { chatId: 7, systemPrompt: "base", userTurn: "go", projectId: 3, chatMode: "work", autoApprove: false } as unknown as RunSpec;
const LINEAGE = { depth: 1, handle: "a1", label: "child", agent: { name: "Child" } } as unknown as RunLineage;
const req = (role: string, extra: Record<string, unknown> = {}) => ({ label: "x", task: "do it", role, ...extra });
const DISTINCT = { excludeOwnerModel: true } as const;

/** The owner's live children, as the registry would list them. */
const live: Array<{ key: number; handle: string }> = [];

function host(over: Partial<ChildRunHostDeps> = {}) {
  const start = vi.fn(async () => undefined);
  const startLocalAgent = vi.fn(async () => undefined);
  const sameModelReview = vi.fn();
  const deps: ChildRunHostDeps = {
    registry: { liveOf: () => live, liveDescendants: () => live.map(child => child.key), lineageOf: () => undefined, requestStop: vi.fn() } as unknown as ChildRuns,
    specOf: (key) => (key === OWNER.key ? { ...OWNER_SPEC, model: "owner/model" } as RunSpec : undefined),
    start,
    wakeFailed: vi.fn(),
    isBusy: () => false,
    autoApproveOf: () => false,
    persistence: {} as ChildRunHostDeps["persistence"],
    announce: vi.fn(),
    sameModelReview,
    startLocalAgent,
    ...over,
  };
  return { childHost: createChildRunHost(deps), start, startLocalAgent, sameModelReview };
}
const specOf = (call: unknown[]) => call[0] as RunSpec;

describe("createChildRunHost: writers, the role filter and the same-model notice", () => {
  it("regression: Stop reaches every descendant and late reports cannot restart the owner", () => {
    const onDescendantStop = vi.fn();
    const registry = { liveOf: () => [], liveDescendants: () => [41, 42],
      lineageOf: () => undefined, requestStop: vi.fn() } as unknown as ChildRuns;
    const { childHost, start } = host({ registry, onDescendantStop });
    childHost.stop(7);
    expect(onDescendantStop.mock.calls).toEqual([[41], [42]]);
    queueRunSteering(7, "finished child");
    expect(childHost.wake(7, "child-report")).toBe(false);
    expect(childHost.wake(7)).toBe(false);
    expect(start).not.toHaveBeenCalled();
    queueRunSteering(7, "new request", { fromPerson: true });
    expect(childHost.wake(7)).toBe(true);
    expect(start).toHaveBeenCalledOnce();
  });

  it("regression: a local-agent child of an editing role is not a writer, and a read-only role runs it read-only", async () => {
    const { childHost, start, startLocalAgent } = host();
    await childHost.startChild(40, LINEAGE, OWNER, req("code", { runtime: { agentId: "codex", label: "Codex" } }));
    expect(specOf(startLocalAgent.mock.calls[0]!)).toMatchObject({ localAgent: "codex" });
    expect(specOf(startLocalAgent.mock.calls[0]!).child).not.toHaveProperty("readOnly");
    await childHost.startChild(41, LINEAGE, OWNER, req("review", { runtime: { agentId: "codex", label: "Codex" } }));
    expect(specOf(startLocalAgent.mock.calls[1]!).child).toMatchObject({ readOnly: true });
    // A reviewer clone excludes nothing from the local-agent child: it served no model of ours.
    served[40] = ["agent/own"];
    await childHost.startChild(42, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    expect(specOf(start.mock.calls[0]!).excludeModels).toEqual(["owner/model"]);
  });

  it("regression: a code-writing clone's served models are excluded from a later reviewer, and its binding rides the spec", async () => {
    const { childHost, start } = host();
    served[50] = ["w/writer"];
    await childHost.startChild(50, LINEAGE, OWNER, req("code"));
    await childHost.startChild(51, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    const spec = specOf(start.mock.calls[1]!);
    expect(spec.excludeModels).toEqual(["owner/model", "w/writer"]);
    expect(spec.excludeModelsBinding).toBe(true);
    expect(typeof spec.onExcludedModelServed).toBe("function");
  });

  it("regression: a reviewer started beside a running writer waits for its first turn, then excludes its model", async () => {
    const { childHost, start } = host();
    delete served[60];
    let release!: () => void;
    start.mockImplementationOnce(() => new Promise<undefined>((resolve) => { release = () => resolve(undefined); }));
    const writer = childHost.startChild(60, LINEAGE, OWNER, req("code"));
    const reviewer = childHost.startChild(61, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(start).toHaveBeenCalledTimes(1);
    served[60] = ["w/late"];
    await reviewer;
    expect(specOf(start.mock.calls[1]!).excludeModels).toEqual(["owner/model", "w/late"]);
    release();
    await writer;
  });

  it("regression: a reviewer pinned to the model that made the change keeps the pin and raises the notice through the port", async () => {
    const { childHost, start, sameModelReview } = host();
    await childHost.startChild(70, LINEAGE, OWNER, req("review", { flowModel: { selection: { mode: "model", model: "owner/model" } } }));
    expect(specOf(start.mock.calls[0]!)).toMatchObject({ model: "owner/model", modelStrict: true });
    expect(sameModelReview).toHaveBeenCalledWith("owner/model");
    // Once per owner run: a second pinned reviewer does not tell the person again.
    await childHost.startChild(71, LINEAGE, OWNER, req("verify", { flowModel: { selection: { mode: "model", model: "owner/model" } } }));
    expect(sameModelReview).toHaveBeenCalledTimes(1);
  });

  it("regression: writers survive an owner turn end while a child is live, so a reviewer on the wake turn excludes the writer's served model", async () => {
    const { childHost, start } = host();
    served[80] = ["w/writer"];
    await childHost.startChild(80, LINEAGE, OWNER, req("code"));
    // The owner's turn ends with another child still working; its report will wake the owner on a NEW run of the same key.
    live.push({ key: 99, handle: "a9" });
    childHost.ownerEnded?.(OWNER.key);
    await childHost.startChild(81, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    expect(specOf(start.mock.calls[1]!).excludeModels).toEqual(["owner/model", "w/writer"]);
    live.length = 0;
  });

  it("regression: writers survive an owner turn end while a child report is unreported in the inbox", async () => {
    const { childHost, start } = host();
    served[82] = ["w/writer"];
    await childHost.startChild(82, LINEAGE, OWNER, req("code"));
    queueRunSteering(OWNER.key, "a1 reported");
    childHost.ownerEnded?.(OWNER.key);
    await childHost.startChild(83, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    expect(specOf(start.mock.calls[1]!).excludeModels).toEqual(["owner/model", "w/writer"]);
    // The wake turn took the report; the owner is idle again with nothing live: now the state goes (no leak).
    drainRunSteering(OWNER.key);
    childHost.childSettled?.(OWNER.key);
    await childHost.startChild(84, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    expect(specOf(start.mock.calls[2]!).excludeModels).toEqual(["owner/model"]);
  });

  it("regression: the state is disposed once the owner is idle with no live or unreported children (no leak across runs)", async () => {
    const { childHost, start, sameModelReview } = host();
    served[85] = ["w/writer"];
    await childHost.startChild(85, LINEAGE, OWNER, req("code"));
    childHost.ownerEnded?.(OWNER.key);
    await childHost.startChild(86, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    expect(specOf(start.mock.calls[1]!).excludeModels).toEqual(["owner/model"]);
    const pinned = { flowModel: { selection: { mode: "model", model: "owner/model" } } };
    await childHost.startChild(87, LINEAGE, OWNER, req("review", pinned));
    childHost.ownerEnded?.(OWNER.key);
    await childHost.startChild(88, LINEAGE, OWNER, req("review", pinned));
    expect(sameModelReview).toHaveBeenCalledTimes(2);
  });

  it("regression: the same-model notice stays once per flow across the owner's wake turns", async () => {
    const { childHost, sameModelReview } = host();
    const pinned = { flowModel: { selection: { mode: "model", model: "owner/model" } } };
    await childHost.startChild(90, LINEAGE, OWNER, req("review", pinned));
    live.push({ key: 98, handle: "a8" });
    childHost.ownerEnded?.(OWNER.key);
    await childHost.startChild(91, LINEAGE, OWNER, req("review", pinned));
    childHost.ownerEnded?.(OWNER.key);
    await childHost.startChild(92, LINEAGE, OWNER, req("verify", pinned));
    expect(sameModelReview).toHaveBeenCalledTimes(1);
    live.length = 0;
  });

  it("regression: dispose of the host drops every owner's state", async () => {
    const { childHost, start } = host();
    served[93] = ["w/writer"];
    await childHost.startChild(93, LINEAGE, OWNER, req("code"));
    live.push({ key: 97, handle: "a7" });
    childHost.ownerEnded?.(OWNER.key);
    childHost.dispose?.();
    await childHost.startChild(94, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    expect(specOf(start.mock.calls[1]!).excludeModels).toEqual(["owner/model"]);
    live.length = 0;
  });

  it("regression: a Stop ends a reviewer's wait for the writers and the reviewer is NOT started", async () => {
    const { childHost, start } = host();
    delete served[95];
    start.mockImplementationOnce(() => new Promise<undefined>(() => undefined));
    void childHost.startChild(95, LINEAGE, OWNER, req("code"));
    const reviewer = childHost.startChild(96, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(start).toHaveBeenCalledTimes(1);
    childHost.stop(96);
    await reviewer;
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("regression: the owner's Stop also ends its children's waits", async () => {
    const { childHost, start } = host();
    delete served[100];
    start.mockImplementationOnce(() => new Promise<undefined>(() => undefined));
    void childHost.startChild(100, LINEAGE, OWNER, req("code"));
    const reviewer = childHost.startChild(101, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    childHost.stop(OWNER.key);
    await reviewer;
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("regression: a writer is registered when its spawn is requested, before a slow setup: a reviewer asked right after it still waits", async () => {
    let calls = 0;
    const subagentModel = vi.fn(async () => {
      calls += 1;
      if (calls === 1) await new Promise((resolve) => setTimeout(resolve, 30));
      return undefined;
    });
    const { childHost, start } = host({ subagentModel });
    delete served[110];
    start.mockImplementationOnce(() => new Promise<undefined>(() => undefined));
    void childHost.startChild(110, LINEAGE, OWNER, req("code"));
    // The reviewer's own setup is instant: its pick runs before the writer has started.
    const reviewer = childHost.startChild(111, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(start).toHaveBeenCalledTimes(1);
    served[110] = ["w/slow"];
    await reviewer;
    expect(specOf(start.mock.calls[1]!).excludeModels).toEqual(["owner/model", "w/slow"]);
  });

  it("regression: a writer whose start fails before running is settled, so a reviewer does not wait for it", async () => {
    let known = false;
    const { childHost } = host({ specOf: (key) => (key === OWNER.key && known ? ({ ...OWNER_SPEC, model: "owner/model" } as RunSpec) : undefined) });
    delete served[120];
    await expect(childHost.startChild(120, LINEAGE, OWNER, req("code"))).rejects.toThrow("not known");
    known = true;
    const started = Date.now();
    await childHost.startChild(121, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    expect(Date.now() - started).toBeLessThan(100);
  });
});
