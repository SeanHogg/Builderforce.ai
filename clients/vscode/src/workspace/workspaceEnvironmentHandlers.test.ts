import { describe, expect, it, vi } from "vitest";
import { LauncherEnvironments } from "../composerCommands/launcherEnvironments";
import { handleEnvironmentMessage, launcherEnvironmentsFrame } from "./workspaceEnvironmentHandlers";
import type { BrainInbound, SurfaceHandlerEnv } from "./workspaceSurfaceTypes";

function setup() {
  const registry = new LauncherEnvironments(0);
  const stopAll = vi.fn(async () => undefined);
  registry.register("a", {
    view: () => ({ id: "a", name: "a", environment: null, tier: null, services: [], edges: [], issues: [], freshness: { updatedAt: 1 } }),
    onChange: () => () => undefined,
    restart: async () => undefined, stopService: async () => undefined, startService: async () => undefined, stopAll,
  });
  const env = { post: vi.fn(), respond: vi.fn() } as unknown as SurfaceHandlerEnv;
  return { registry, env, stopAll };
}
const msg = (m: Record<string, unknown>) => m as unknown as BrainInbound;

describe("handleEnvironmentMessage", () => {
  it("answers environments.sync with the whole current frame", async () => {
    const { registry, env } = setup();
    expect(await handleEnvironmentMessage(msg({ type: "environments.sync" }), env, registry)).toBe(true);
    expect(env.post).toHaveBeenCalledWith(launcherEnvironmentsFrame(registry));
    expect(launcherEnvironmentsFrame(registry).environments.map((e) => e.id)).toEqual(["a"]);
  });

  it("runs environments.command and answers ok", async () => {
    const { registry, env, stopAll } = setup();
    await handleEnvironmentMessage(msg({ type: "environments.command", id: "r1", envId: "a", command: "stopEnvironment" }), env, registry);
    expect(stopAll).toHaveBeenCalled();
    expect(env.respond).toHaveBeenCalledWith("r1", true, true);
  });

  it("regression: a command for a vanished run answers with its error instead of leaving the request pending", async () => {
    const { registry, env } = setup();
    await handleEnvironmentMessage(msg({ type: "environments.command", id: "r2", envId: "gone", command: "stopEnvironment" }), env, registry);
    expect(env.respond).toHaveBeenCalledWith("r2", false, undefined, expect.stringContaining("no longer running"));
  });

  it("refuses an unknown command and ignores other messages", async () => {
    const { registry, env } = setup();
    await handleEnvironmentMessage(msg({ type: "environments.command", id: "r3", envId: "a", command: "rm -rf" }), env, registry);
    expect(env.respond).toHaveBeenCalledWith("r3", false, undefined, expect.any(String));
    expect(await handleEnvironmentMessage(msg({ type: "model.set" }), env, registry)).toBe(false);
  });
});
