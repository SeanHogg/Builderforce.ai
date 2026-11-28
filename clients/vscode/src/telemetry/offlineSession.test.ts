import type { ExtensionContext } from "vscode";
import { expect, it, vi } from "vitest";

const host = vi.hoisted(() => {
  let healthChanged = () => {};
  return {
    health: "online",
    mode: "hybrid",
    emit: vi.fn(),
    subscribe(listener: () => void) {
      healthChanged = listener;
      return () => { healthChanged = () => {}; };
    },
    changeHealth(health: string) {
      this.health = health;
      healthChanged();
    },
  };
});

vi.mock("vscode", () => ({
  env: { isTelemetryEnabled: true, onDidChangeTelemetryEnabled: () => ({ dispose() {} }) },
}));
vi.mock("../platform/platformPolicy", () => ({
  platformPolicyResolved: async () => {},
  platformInferenceMode: () => host.mode,
  platformPolicy: () => ({ subscribe: () => () => {} }),
}));
vi.mock("../bfApi/platformHealth", () => ({
  platformHealth: { state: () => host.health, subscribe: host.subscribe },
}));
vi.mock("./productEvents", () => ({ emitProductEvent: host.emit }));

import { trackOfflineSession } from "./offlineSession";

it("persists and emits only one count when an editor session goes offline repeatedly", async () => {
  const update = vi.fn(async () => {});
  const subscriptions: Array<{ dispose(): void }> = [];
  const context = { workspaceState: { get: () => 2, update }, subscriptions } as unknown as ExtensionContext;
  trackOfflineSession(context);
  await Promise.resolve();
  expect(update).not.toHaveBeenCalled();

  host.changeHealth("unreachable");
  host.changeHealth("online");
  host.changeHealth("unreachable");

  expect(update.mock.calls).toEqual([["builderforce.telemetry.offlineSessions", 3]]);
  expect(host.emit.mock.calls).toEqual([["offline.session", { surface: "vscode" }]]);
  for (const subscription of subscriptions) subscription.dispose();
});
