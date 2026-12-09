import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnvironmentView } from "@seanhogg/builderforce-webcontainers-core/app/view";
import type { LauncherEnvironmentControl } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { LauncherEnvironments } from "./launcherEnvironments";

const view = (id: string): EnvironmentView => ({
  id, name: id, environment: null, tier: null, services: [{ id: "web" } as never], edges: [], issues: [], freshness: { updatedAt: 1 },
});

function control(id: string, over: Partial<LauncherEnvironmentControl> = {}) {
  const listeners = new Set<() => void>();
  let current: EnvironmentView | null = view(id);
  const c = {
    view: () => current,
    onChange: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    restart: vi.fn(async () => undefined),
    stopService: vi.fn(async () => undefined),
    startService: vi.fn(async () => undefined),
    stopAll: vi.fn(async () => undefined),
    emit: () => listeners.forEach((l) => l()),
    end: () => { current = null; },
    listeners,
    ...over,
  };
  return c;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("LauncherEnvironments", () => {
  it("lists every registered run with a view, with its logs", () => {
    const registry = new LauncherEnvironments(10);
    const a = control("a", { logs: () => [{ serviceId: "web", source: "output", text: "hi", at: 1 }] });
    registry.register("a", a);
    registry.register("b", control("b"));
    expect(registry.entries().map((e) => e.id)).toEqual(["a", "b"]);
    expect(registry.entries()[0]!.logs).toEqual([{ serviceId: "web", text: "hi", at: 1 }]);
  });

  it("leaves out a run whose runtime was stopped", () => {
    const registry = new LauncherEnvironments(10);
    const a = control("a");
    registry.register("a", a);
    a.end();
    expect(registry.entries()).toEqual([]);
  });

  it("regression: a burst of runtime events is ONE change notification", () => {
    const registry = new LauncherEnvironments(10);
    const a = control("a");
    registry.register("a", a);
    vi.advanceTimersByTime(10);
    const listener = vi.fn();
    registry.onDidChange(listener);
    a.emit(); a.emit(); a.emit();
    vi.advanceTimersByTime(10);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("notifies when a run is registered and when it is removed", () => {
    const registry = new LauncherEnvironments(10);
    const listener = vi.fn();
    registry.onDidChange(listener);
    const off = registry.register("a", control("a"));
    vi.advanceTimersByTime(10);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    vi.advanceTimersByTime(10);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(registry.entries()).toEqual([]);
  });

  it("removing a run releases its runtime listener", () => {
    const registry = new LauncherEnvironments(10);
    const a = control("a");
    const off = registry.register("a", a);
    expect(a.listeners.size).toBe(1);
    off();
    expect(a.listeners.size).toBe(0);
  });

  it("regression: a stale removal does not drop the run that replaced it", () => {
    const registry = new LauncherEnvironments(10);
    const offFirst = registry.register("a", control("a"));
    registry.register("a", control("a"));
    offFirst();
    expect(registry.entries().map((e) => e.id)).toEqual(["a"]);
  });

  it("runs each command against the named run's runtime", async () => {
    const registry = new LauncherEnvironments(10);
    const a = control("a");
    registry.register("a", a);
    await registry.command("a", "restart", "web");
    await registry.command("a", "stopService", "web");
    await registry.command("a", "startService", "web");
    await registry.command("a", "stopEnvironment");
    expect(a.restart).toHaveBeenCalledWith("web");
    expect(a.stopService).toHaveBeenCalledWith("web");
    expect(a.startService).toHaveBeenCalledWith("web");
    expect(a.stopAll).toHaveBeenCalledTimes(1);
  });

  it("rejects a command for a run that is gone, or a service command with no service", async () => {
    const registry = new LauncherEnvironments(10);
    registry.register("a", control("a"));
    await expect(registry.command("zzz", "stopEnvironment")).rejects.toThrow(/no longer running/);
    await expect(registry.command("a", "restart")).rejects.toThrow(/needs a service/);
  });
});
