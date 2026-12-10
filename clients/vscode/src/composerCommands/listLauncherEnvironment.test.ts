import { describe, expect, it, vi } from "vitest";
import type { EnvironmentView } from "@seanhogg/builderforce-webcontainers-core/app/view";
import type { LauncherEnvironmentControl } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { LauncherEnvironments } from "./launcherEnvironments";
import { launcherEnvironmentId, listLauncherEnvironment } from "./listLauncherEnvironment";

const view: EnvironmentView = { id: "a", name: "a", environment: null, tier: null, services: [], edges: [], issues: [], freshness: { updatedAt: 1 } };
const control = (): LauncherEnvironmentControl => ({
  view: () => view, onChange: () => () => undefined,
  restart: async () => undefined, stopService: async () => undefined, startService: async () => undefined, stopAll: async () => undefined,
});

describe("launcherEnvironmentId", () => {
  it("regression: is never a bare number or a local: workspace id", () => {
    for (const id of [launcherEnvironmentId({ projectDir: "7" }), launcherEnvironmentId({ projectDir: "local:x" }), launcherEnvironmentId({ projectDir: "/a", page: "p.html" })]) {
      expect(Number.isInteger(Number(id))).toBe(false);
      expect(id.startsWith("local:")).toBe(false);
    }
  });

  it("names a page apart from its folder", () => {
    expect(launcherEnvironmentId({ projectDir: "/a", page: "p.html" })).not.toBe(launcherEnvironmentId({ projectDir: "/a" }));
  });
});

describe("listLauncherEnvironment", () => {
  it("lists the launcher's environment until it is closed, then closes it", async () => {
    const registry = new LauncherEnvironments(10);
    const close = vi.fn(async () => undefined);
    const listed = listLauncherEnvironment(registry, { projectDir: "/a" }, { url: "https://x", port: 1, close, environment: control() });
    expect(registry.entries().map((entry) => entry.id)).toEqual([launcherEnvironmentId({ projectDir: "/a" })]);
    expect(listed.url).toBe("https://x");
    expect(listed.port).toBe(1);
    await listed.close();
    expect(registry.entries()).toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
    registry.dispose();
  });

  it("regression: a launcher with no environment control is returned as it is, listing nothing", () => {
    const registry = new LauncherEnvironments(10);
    const launcher = { url: "https://x", close: async () => undefined };
    expect(listLauncherEnvironment(registry, { projectDir: "/a" }, launcher)).toBe(launcher);
    expect(registry.entries()).toEqual([]);
    registry.dispose();
  });
});
