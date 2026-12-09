import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnvironmentView } from "@seanhogg/builderforce-webcontainers-core/app/view";
import type { LauncherEnvironmentControl } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { LauncherEnvironments, registerLauncherEnvironments } from "./launcherEnvironments";

const view = (): EnvironmentView => ({
  id: "a", name: "a", environment: null, tier: null, services: [{ id: "web" } as never], edges: [], issues: [], freshness: { updatedAt: 1 },
});

function control(logs?: () => Array<{ serviceId: string; source: "output" | "runtime"; text: string; at?: number }>) {
  return {
    view: () => view(),
    ...(logs ? { logs } : {}),
    onChange: () => () => undefined,
    restart: vi.fn(async () => undefined),
    stopService: vi.fn(async () => undefined),
    startService: vi.fn(async () => undefined),
    stopAll: vi.fn(async () => undefined),
  } satisfies LauncherEnvironmentControl;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("LauncherEnvironments commands", () => {
  it("regression: rejects a service the environment does not have, without reaching the runtime", async () => {
    const registry = new LauncherEnvironments(10);
    const a = control();
    registry.register("a", a);
    for (const command of ["restart", "stopService", "startService"] as const) {
      await expect(registry.command("a", command, "../../etc")).rejects.toThrow(/no service/);
    }
    expect(a.restart).not.toHaveBeenCalled();
    expect(a.stopService).not.toHaveBeenCalled();
    expect(a.startService).not.toHaveBeenCalled();
  });

  it("regression: an untrusted workspace may not restart or start a service, but may stop", async () => {
    const registry = new LauncherEnvironments(10);
    registry.configure({ trusted: () => false });
    const a = control();
    registry.register("a", a);
    await expect(registry.command("a", "restart", "web")).rejects.toThrow(/Trust this workspace/);
    await expect(registry.command("a", "startService", "web")).rejects.toThrow(/Trust this workspace/);
    await registry.command("a", "stopService", "web");
    await registry.command("a", "stopEnvironment");
    expect(a.restart).not.toHaveBeenCalled();
    expect(a.startService).not.toHaveBeenCalled();
    expect(a.stopService).toHaveBeenCalledWith("web");
    expect(a.stopAll).toHaveBeenCalledTimes(1);
  });

  it("re-checks trust on every command: trust granted later lets the restart through", async () => {
    const registry = new LauncherEnvironments(10);
    let trusted = false;
    registry.configure({ trusted: () => trusted });
    const a = control();
    registry.register("a", a);
    await expect(registry.command("a", "restart", "web")).rejects.toThrow();
    trusted = true;
    await registry.command("a", "restart", "web");
    expect(a.restart).toHaveBeenCalledWith("web");
  });

  it("words a refusal with the host's text", async () => {
    const registry = new LauncherEnvironments(10);
    registry.configure({ trusted: () => false, text: { gone: () => "g", noService: () => "n", needsService: () => "s", untrusted: "nope", notACommand: "huh" } });
    expect(registry.notACommand()).toBe("huh");
    registry.register("a", control());
    await expect(registry.command("a", "restart", "web")).rejects.toThrow("nope");
    await expect(registry.command("a", "restart", "x")).rejects.toThrow("n");
  });
});

describe("LauncherEnvironments logs", () => {
  it("regression: undated output keeps the instant it was first seen, so a frame does not re-date it", () => {
    const registry = new LauncherEnvironments(10);
    let window = [{ serviceId: "web", source: "output" as const, text: "one" }];
    registry.register("a", control(() => window));
    vi.setSystemTime(1_000);
    expect(registry.entries()[0]!.logs).toEqual([{ serviceId: "web", text: "one", at: 1_000 }]);
    window = [...window, { serviceId: "web", source: "output", text: "two" }];
    vi.setSystemTime(2_000);
    expect(registry.entries()[0]!.logs!.map((line) => line.at)).toEqual([1_000, 2_000]);
  });
});

describe("registerLauncherEnvironments", () => {
  it("pushes a frame on change, configures the registry and disposes it with the extension", () => {
    const registry = new LauncherEnvironments(10);
    const subscriptions: Array<{ dispose(): unknown }> = [];
    const notify = vi.fn();
    registerLauncherEnvironments({ subscriptions }, { notify, trusted: () => false }, registry);
    registry.register("a", control());
    vi.advanceTimersByTime(10);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(subscriptions).toHaveLength(2);
    subscriptions.forEach((subscription) => subscription.dispose());
    expect(registry.entries()).toEqual([]);
  });
});
