import { beforeEach, describe, expect, it } from "vitest";
import type { ChannelPlugin } from "../channels/plugins/types.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { setActivePluginRegistry } from "../plugins/runtime.js";
import { createTestRegistry } from "../test-utils/channel-plugins.js";
import { buildChannelBindings, resolveBindingDefaultAccountId } from "./agents.bindings.js";
import { listProvidersForAgent, summarizeBindings } from "./agents.providers.js";

const cfg = {} as BuilderForceAgentsConfig;

const demoPlugin = {
  id: "demo",
  meta: { id: "demo", label: "Demo", forceAccountBinding: true },
  config: { listAccountIds: () => ["alpha", "work"], defaultAccountId: () => "work" },
} as unknown as ChannelPlugin;

describe("default account of a binding without an account id", () => {
  beforeEach(() => {
    setActivePluginRegistry(
      createTestRegistry([{ pluginId: "demo", plugin: demoPlugin, source: "test" }]),
    );
  });

  it("uses the plugin's default account, or the default id for an unknown channel", () => {
    expect(resolveBindingDefaultAccountId(cfg, "demo")).toBe("work");
    expect(resolveBindingDefaultAccountId(cfg, "missing")).toBe("default");
  });

  it("regression: new bindings and binding summaries agree on the account", () => {
    expect(buildChannelBindings({ agentId: "main", selection: ["demo"], config: cfg })).toEqual([
      { agentId: "main", match: { channel: "demo", accountId: "work" } },
    ]);

    const bindings = [{ agentId: "main", match: { channel: "demo" } }];
    expect(summarizeBindings(cfg, bindings)).toEqual(["Demo work"]);
    expect(
      listProvidersForAgent({ summaryIsDefault: false, cfg, bindings, providerStatus: new Map() }),
    ).toEqual(["Demo work: unknown"]);
  });
});
