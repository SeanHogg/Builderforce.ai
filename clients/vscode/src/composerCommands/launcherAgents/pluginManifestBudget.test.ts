// @vitest-environment jsdom
/**
 * The `agents` launcher plugin follows the manifest's workforce budget live: an edit while the launch runs reaches
 * `workforce.setBudget` (only when the budget changed), the subscription ends with the launch, and a failure is reported.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LauncherPluginContext } from "@seanhogg/builderforce-webcontainers/launcher/server";

const fake = vi.hoisted(() => ({
  setBudget: vi.fn(),
  stop: vi.fn(async (_reason?: string) => undefined),
  /** When set, `startBrowserWorkforce` waits for it. */
  gate: undefined as Promise<void> | undefined,
  /** When set, the start rejects / the world's mount throws with it. */
  startError: undefined as Error | undefined,
  mountError: undefined as Error | undefined,
}));

vi.mock("@builderforce/agent-workforce/browser", async (importActual) => {
  const actual = await importActual<Record<string, unknown>>();
  const { createWorkforceRuntime } = await import("@seanhogg/builderforce-webcontainers/agents");
  // The real `createManifestWorkforceRuntime` binds `browserWorkforceEngine` from its own module (`./browser.js`), so replacing
  // that export alone never reaches it: the assembly is rebuilt here over the same runtime, with the fake engine below.
  const fakeEngine = async () => {
    await fake.gate;
    if (fake.startError) throw fake.startError;
    const workforce = { events: { subscribe: () => () => undefined }, scope: "s", setBudget: fake.setBudget, stop: fake.stop, assignments: () => [], resolveApproval: vi.fn(), assign: vi.fn(), kickoff: vi.fn() };
    return {
      ok: true,
      session: {
        org: { budget: { usdPerDay: 5 } },
        workforce,
        assign: workforce.assign,
        kickoff: workforce.kickoff,
        hasAssignments: () => false,
        status: () => ({}),
        checkpoint: async () => undefined,
        stop: (reason?: string) => workforce.stop(reason),
      },
    };
  };
  return {
    ...actual,
    browserWorkforceEngine: fakeEngine,
    createManifestWorkforceRuntime: (options: { services(): unknown }) =>
      createWorkforceRuntime({ engine: fakeEngine as never, services: async () => (await options.services()) as never }),
  };
});
vi.mock("@builderforce/agent-world", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  createWorldStore: () => ({ close: vi.fn() }),
  mountWorkforceControls: () => {
    if (fake.mountError) throw fake.mountError;
    return { destroy: vi.fn() };
  },
}));

const { activate } = await import("./plugin");

const manifestWith = (budget: Record<string, number> | undefined, extra: Record<string, unknown> = {}) => ({
  version: 1,
  name: "growth",
  resources: { brain: { type: "ai", models: ["acme/model"] } },
  agents: { executive: { role: "supervisor", instructions: "agents/executive.md", tools: [] } },
  capabilities: { workforce: { executive: "executive", ...(budget ? { budget } : {}), ...extra } },
});

function launch() {
  let listener: ((next: unknown) => void) | undefined;
  const unsubscribe = vi.fn();
  const report = vi.fn();
  const abort = new AbortController();
  const context = {
    manifest: manifestWith({ usdPerDay: 5 }),
    environment: "local",
    state: { checkpoints: "none" },
    hasPreview: false,
    runtime: { fs: { readText: () => undefined } },
    application: { applicationId: "app-1" },
    environmentPort: () => ({}),
    hostRelay: {},
    schedule: { bind: () => () => undefined },
    shield: { report: vi.fn() },
    config: { tab: "Agents", failed: "Failed: {message}", budgetFailed: "{message}: budget not applied", noModel: "No model relay.", labels: {} },
    panels: { add: () => undefined, show: () => undefined },
    onManifestChange: (fn: (next: unknown) => void) => {
      listener = fn;
      return unsubscribe;
    },
    report,
    signal: abort.signal,
  } as unknown as LauncherPluginContext;
  return { context, report, abort, unsubscribe, edit: (next: unknown) => listener!(next) };
}

beforeEach(() => {
  fake.setBudget.mockReset();
  fake.stop.mockClear();
  fake.gate = undefined;
  fake.startError = undefined;
  fake.mountError = undefined;
});

describe("the agents plugin follows the manifest budget", () => {
  it("regression: a budget edit calls setBudget with the new budget", async () => {
    const { context, edit } = launch();
    await activate(context);
    edit(manifestWith({ usdPerDay: 9, usdPerMonth: 100 }));
    expect(fake.setBudget).toHaveBeenCalledWith({ usdPerDay: 9, usdPerMonth: 100 });
  });

  it("regression: an unrelated edit does not call setBudget", async () => {
    const { context, edit } = launch();
    await activate(context);
    edit(manifestWith({ usdPerDay: 5 }, { objectives: { leads: { description: "Find leads" } } }));
    expect(fake.setBudget).not.toHaveBeenCalled();
  });

  it("regression: a manifest edit delivered while the workforce is still starting is applied once it is up", async () => {
    let open!: () => void;
    fake.gate = new Promise<void>((resolve) => (open = resolve));
    const { context, edit } = launch();
    const activating = activate(context);
    edit(manifestWith({ usdPerDay: 9 }));
    expect(fake.setBudget).not.toHaveBeenCalled();
    open();
    await activating;
    expect(fake.setBudget).toHaveBeenCalledWith({ usdPerDay: 9 });
  });

  it("regression: removing the budget calls setBudget({}) so the caps lift", async () => {
    const { context, edit } = launch();
    await activate(context);
    edit(manifestWith(undefined));
    expect(fake.setBudget).toHaveBeenCalledWith({});
  });

  it("regression: a setBudget throw is reported and the baseline does not advance, so redelivering the edit retries", async () => {
    fake.setBudget.mockImplementationOnce(() => {
      throw new Error("ledger closed");
    });
    const { context, edit, report } = launch();
    await activate(context);
    edit(manifestWith({ usdPerDay: 9 }));
    expect(report).toHaveBeenCalledWith({ kind: "error", subject: "agents", text: "ledger closed: budget not applied" });
    edit(manifestWith({ usdPerDay: 9 }));
    expect(fake.setBudget).toHaveBeenCalledTimes(2);
  });

  it("regression: an edit to 9 and back to 5 applies both, the last being { usdPerDay: 5 }", async () => {
    const { context, edit } = launch();
    await activate(context);
    edit(manifestWith({ usdPerDay: 9 }));
    edit(manifestWith({ usdPerDay: 5 }));
    expect(fake.setBudget).toHaveBeenCalledTimes(2);
    expect(fake.setBudget).toHaveBeenLastCalledWith({ usdPerDay: 5 });
  });

  it("dispose unsubscribes, stops the workforce, and a later edit applies nothing", async () => {
    const { context, abort, unsubscribe, edit } = launch();
    await activate(context);
    expect(unsubscribe).not.toHaveBeenCalled();
    abort.abort();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(fake.stop).toHaveBeenCalledTimes(1);
    edit(manifestWith({ usdPerDay: 9 }));
    expect(fake.setBudget).not.toHaveBeenCalled();
  });

  it("regression: an abort during the pending start unsubscribes and stops the workforce that then starts", async () => {
    let open!: () => void;
    fake.gate = new Promise<void>((resolve) => (open = resolve));
    const { context, abort, unsubscribe } = launch();
    const activating = activate(context);
    abort.abort();
    open();
    await activating;
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(fake.stop).toHaveBeenCalledTimes(1);
  });

  it("regression: a failed start unsubscribes and reports", async () => {
    fake.startError = new Error("relay down");
    const { context, unsubscribe, report } = launch();
    await expect(activate(context)).rejects.toThrow("relay down");
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ kind: "error", subject: "agents", text: "Failed: relay down" });
  });

  it("regression: a mount throw unsubscribes and stops the started workforce", async () => {
    fake.mountError = new Error("no dom");
    const { context, unsubscribe } = launch();
    await expect(activate(context)).rejects.toThrow("no dom");
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(fake.stop).toHaveBeenCalledTimes(1);
  });

  it("regression: a throwing reader is reported, not swallowed", async () => {
    const { context, edit, report } = launch();
    await activate(context);
    edit({ get capabilities(): never { throw new Error("bad manifest"); } });
    expect(fake.setBudget).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith({ kind: "error", subject: "agents", text: "bad manifest: budget not applied" });
  });
});
