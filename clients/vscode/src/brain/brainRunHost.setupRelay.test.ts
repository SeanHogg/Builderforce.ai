/**
 * The relay of a run's HOST setup (`brainRunHost.ts` `opening`): the setup's spans (`hostWorkflow.ts`) are written into the
 * run key's cell before the run opens. They are not relayed as they happen (the panel's first view of a run is the live
 * one, after the catalog's `run.tools`); they ride the run's first live frame. A setup that ends WITHOUT opening the run
 * (a Stop during it, a step that throws) is relayed once as it ends, so the panel still gets what it wrote.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { resetBrainRunStore, type BrainTraceEvent } from "@seanhogg/builderforce-brain-embedded";
import { createBrainRunHost, type RunHostMessage } from "./brainRunHost";
import { freshChatId, ports, sink, start } from "./brainRunHostTestKit";

type Sync = Extract<RunHostMessage, { type: "run.sync" }>;

const syncsOf = (frames: RunHostMessage[], chatId: number): Sync[] =>
  frames.filter((f): f is Sync => f.type === "run.sync" && f.chatId === chatId);

/** The operations named by a frame's workflow spans (`runWorkflow.ts` keeps the metric as the event's args). */
const operationsOf = (spans: BrainTraceEvent[] | undefined): string[] =>
  (spans ?? []).map((e) => (e.args as { operation?: string } | undefined)?.operation ?? "");

beforeEach(() => {
  resetBrainRunStore();
});

describe("the relay of a run's host setup", () => {
  it("regression: nothing of the setup is relayed before the catalog — the first run.sync is the live run, after run.tools", async () => {
    const chatId = freshChatId();
    const host = createBrainRunHost(ports({ script: [{ text: "Streamed reply." }] }));
    const s = sink();
    host.attach(s);
    await start(chatId, host);
    const types = s.frames.map((f) => f.type);
    const firstSync = types.indexOf("run.sync");
    expect(firstSync).toBeGreaterThan(types.indexOf("run.tools"));
    expect(syncsOf(s.frames, chatId)[0]?.snapshot.running).toBe(true);
  });

  it("regression: the setup's spans are not lost — they ride the run's first live frame", async () => {
    const chatId = freshChatId();
    const host = createBrainRunHost(ports({ script: [{ text: "ok" }] }));
    const s = sink();
    host.attach(s);
    await start(chatId, host);
    const first = syncsOf(s.frames, chatId)[0];
    expect(first?.workflowFrom).toBe(0);
    expect(operationsOf(first?.workflow)).toEqual(expect.arrayContaining(["host_policy_gates", "host_tool_catalog", "host_model_setup"]));
  });

  it("regression: a run stopped during its setup still relays what the setup wrote, before run.settled", async () => {
    const chatId = freshChatId();
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let entered!: () => void;
    const inGates = new Promise<void>((resolve) => { entered = resolve; });
    const host = createBrainRunHost(
      ports({
        script: [{ text: "never" }],
        policyGates: async () => {
          entered();
          await held;
          return [];
        },
      }),
    );
    const s = sink();
    host.attach(s);
    const run = start(chatId, host);
    await inGates;
    host.stop(chatId);
    release();
    await run;
    const types = s.frames.map((f) => f.type);
    expect(types).not.toContain("run.tools");
    expect(types[types.length - 1]).toBe("run.settled");
    const syncs = syncsOf(s.frames, chatId);
    expect(syncs.length).toBeGreaterThan(0);
    expect(syncs[syncs.length - 1]?.snapshot.running).toBe(false);
    expect(operationsOf(syncs.flatMap((f) => f.workflow ?? []))).toContain("host_policy_gates");
    expect(operationsOf(syncs.flatMap((f) => f.workflow ?? []))).toContain("user_stop");
    // Relayed once as the setup ended, not on every span it wrote.
    expect(syncs.length).toBe(1);
  });

  it("regression: a setup step that throws relays its failed span before run.failed", async () => {
    const chatId = freshChatId();
    const host = createBrainRunHost(ports({ script: [{ text: "never" }], policyGates: async () => { throw new Error("policy unreadable"); } }));
    const s = sink();
    host.attach(s);
    await start(chatId, host);
    const types = s.frames.map((f) => f.type);
    expect(types[types.length - 1]).toBe("run.failed");
    const syncs = syncsOf(s.frames, chatId);
    expect(syncs).toHaveLength(1);
    expect(types.indexOf("run.sync")).toBeLessThan(types.indexOf("run.failed"));
    // The span's opening (`running`) and its close are separate events; the close says it failed.
    const gateStatuses = (syncs[0]?.workflow ?? [])
      .map((e) => e.args as { operation?: string; status?: string } | undefined)
      .filter((m) => m?.operation === "host_policy_gates")
      .map((m) => m?.status);
    expect(gateStatuses).toContain("failed");
  });
});
