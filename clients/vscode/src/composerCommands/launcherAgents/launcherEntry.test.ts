import type { LauncherPluginContext } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { expect, it, vi } from "vitest";
import { activate } from "./launcherEntry";

const runtime = vi.hoisted(() => ({ loaded: vi.fn(), activate: vi.fn() }));
vi.mock("./plugin", () => {
  runtime.loaded();
  return { activate: runtime.activate };
});

it("imports the runtime only for a live manifest with agents and honors cancellation during import", async () => {
  const controller = new AbortController();
  const context = { manifest: {}, signal: controller.signal } as LauncherPluginContext;
  await activate(context);
  const agents = { ...context, manifest: { ...context.manifest, agents: { executive: { role: "supervisor", tools: [], instructions: "agents/executive.md" } } } } as LauncherPluginContext;
  await activate({ ...agents, signal: AbortSignal.abort() });
  expect(runtime.loaded).not.toHaveBeenCalled();

  const pending = activate(agents);
  controller.abort();
  await pending;
  expect(runtime.activate).not.toHaveBeenCalled();
  const current = { ...agents, signal: new AbortController().signal };
  await activate(current);
  expect(runtime.loaded).toHaveBeenCalledTimes(1);
  expect(runtime.activate).toHaveBeenCalledExactlyOnceWith(current);
});
