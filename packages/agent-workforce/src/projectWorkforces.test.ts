/**
 * The workforces a tab runs (moved from the web's `browserWorkforces.test.ts`, assertions unchanged): a relaunch of a project
 * waits for the predecessor's stop (its final checkpoint save) before it starts and recovers, so the predecessor's last state
 * is never overwritten by, or lost to, the new launch.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorkforceRuntime } from "@seanhogg/builderforce-webcontainers/agents";
import { createProjectWorkforces, type WorkforceRun } from "./projectWorkforces.js";
import type { BrowserWorkforceRuntime } from "./manifestWorkforce.js";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A runtime over a fake engine: `start` is what the engine does when the workforce starts. */
function runtimeOver(workforce: Record<string, unknown>, start: () => Promise<void> | void = () => undefined): BrowserWorkforceRuntime {
  return createWorkforceRuntime({
    engine: async () => {
      await start();
      return {
        ok: true as const,
        session: {
          org: { budget: {} },
          workforce,
          assign: () => ({ ok: false as const, error: "no" }),
          kickoff: () => ({ ok: false as const, error: "no" }),
          hasAssignments: () => false,
          status: () => ({}),
          checkpoint: async () => undefined,
          stop: (reason?: string) => (workforce.stop as (reason?: string) => Promise<void>)(reason),
        },
      };
    },
    services: () => ({ manifest: {} }) as never,
  }) as unknown as BrowserWorkforceRuntime;
}

const run = (extra: Partial<WorkforceRun> = {}): WorkforceRun => ({ onState: () => () => undefined, services: () => [], ...extra });

const workforces = createProjectWorkforces<WorkforceRun>({ createRuntime: async () => { throw new Error("these runs bring their own runtime"); }, onError: () => () => undefined });

afterEach(async () => {
  await workforces.stop("p", "test over");
});

describe("launch", () => {
  it("regression: a relaunch waits for a predecessor that is still stopping (its final save), then starts", async () => {
    const order: string[] = [];
    let finishStop!: () => void;
    const slowStop = new Promise<void>((resolve) => (finishStop = resolve));
    const forRun = (name: string, stopped: Promise<void>) =>
      run({
        workforce: runtimeOver(
          {
            setBudget: () => undefined,
            stop: async () => {
              order.push(`stop:${name}`);
              await stopped;
              order.push(`stopped:${name}`);
            },
          },
          () => void order.push(`start:${name}`),
        ),
      });

    await workforces.launch("p", forRun("a", slowStop));
    // Its run ended elsewhere: the stop is under way and nobody awaits it.
    const stopping = workforces.stop("p", "The app stopped.");
    const second = workforces.launch("p", forRun("b", Promise.resolve()));
    await tick();
    await tick();
    expect(order).toEqual(["start:a", "stop:a"]);
    finishStop();
    await stopping;
    await second;
    expect(order).toEqual(["start:a", "stop:a", "stopped:a", "start:b"]);
  });

  it("regression: a budget edited while the workforce is still starting is applied right after it starts", async () => {
    const setBudget = vi.fn();
    let listener: { read(): (manifest: unknown) => void } | undefined;
    let finishStart!: () => void;
    const starting = new Promise<void>((resolve) => (finishStart = resolve));
    const watching = run({
      workforce: runtimeOver({ setBudget, stop: async () => undefined }, () => starting),
      watchManifest: ((sink: { read(): (manifest: unknown) => void }) => ((listener = sink), () => undefined)) as WorkforceRun["watchManifest"],
    });

    const launching = workforces.launch("p", watching);
    await tick();
    await tick();
    // The edit lands before the engine's start resolves.
    listener!.read()({ name: "org", agents: { a: { role: "writer" } }, capabilities: { workforce: { budget: { usdPerDay: 9 } } } });
    expect(setBudget).not.toHaveBeenCalled();
    finishStart();
    await launching;
    expect(setBudget).toHaveBeenCalledTimes(1);
    expect(setBudget.mock.calls[0]![0]).toMatchObject({ usdPerDay: 9 });
  });

  it("regression: VS Code and web launch the workforce through the one runtime registry (a run's runtime is the launch path, built once)", async () => {
    const built = vi.fn(async () => runtimeOver({ setBudget: () => undefined, stop: async () => undefined }));
    const registry = createProjectWorkforces<WorkforceRun>({ createRuntime: built, onError: () => () => undefined });
    const hosted = run({ workforceHost: async () => ({}) as never });
    const first = await registry.launch("q", hosted);
    const again = await registry.launch("q", hosted);
    expect(first.ok && again.ok && again.already).toBe(true);
    expect(built).toHaveBeenCalledTimes(1);
    await registry.stop("q", "test over");
  });

  it("regression: two runs of one project launched at the same moment are each answered about their own run", async () => {
    let finishStart!: () => void;
    const slowStart = new Promise<void>((resolve) => (finishStart = resolve));
    const workforce = () => ({ setBudget: () => undefined, stop: async () => undefined });
    const a = run({ workforce: runtimeOver(workforce(), () => slowStart) });
    const b = run({ workforce: runtimeOver(workforce()) });

    const ofA = workforces.launch("p", a);
    const again = workforces.launch("p", a);
    const ofB = workforces.launch("p", b);
    finishStart();
    expect(await ofA).toMatchObject({ ok: true, launched: { session: a } });
    expect(await again).toMatchObject({ ok: true, launched: { session: a } });
    const answered = await ofB;
    expect(answered.ok && answered.launched.session).toBe(b);
    expect(workforces.workforceFor("p")?.session).toBe(b);
  });

  it("a run that declares no agents is not-declared, and runDeclaresAgents says why", async () => {
    const bare = run();
    expect(workforces.runDeclaresAgents(bare)).toBe(false);
    expect(await workforces.launch("p", bare)).toEqual({ ok: false, code: "not-declared" });
  });
});
