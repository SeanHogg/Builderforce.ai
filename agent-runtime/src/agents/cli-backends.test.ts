import { describe, expect, it } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { resolveCliBackendConfig, resolveCliBackendIds } from "./cli-backends.js";
import { isCliProvider } from "./model-selection.js";

describe("resolveCliBackendConfig reliability merge", () => {
  it("deep-merges reliability watchdog overrides for codex", () => {
    const cfg = {
      agents: {
        defaults: {
          cliBackends: {
            "codex-cli": {
              command: "codex",
              reliability: {
                watchdog: {
                  resume: {
                    noOutputTimeoutMs: 42_000,
                  },
                },
              },
            },
          },
        },
      },
    } satisfies BuilderForceAgentsConfig;

    const resolved = resolveCliBackendConfig("codex-cli", cfg);

    expect(resolved).not.toBeNull();
    expect(resolved?.config.reliability?.watchdog?.resume?.noOutputTimeoutMs).toBe(42_000);
    // Ensure defaults are retained when only one field is overridden.
    expect(resolved?.config.reliability?.watchdog?.resume?.noOutputTimeoutRatio).toBe(0.3);
    expect(resolved?.config.reliability?.watchdog?.resume?.minMs).toBe(60_000);
    expect(resolved?.config.reliability?.watchdog?.resume?.maxMs).toBe(180_000);
    expect(resolved?.config.reliability?.watchdog?.fresh?.noOutputTimeoutRatio).toBe(0.8);
  });
});

describe("claude-cli model aliases", () => {
  it("maps every spelling of a release onto the family word the CLI accepts, current flagships included", () => {
    // The aliases belong to the one-shot CLI mode, which `claude-cli` now runs only when asked for.
    const legacyCli = { agents: { defaults: { cliBackends: { "claude-cli": { protocol: "cli", command: "claude" } } } } } satisfies BuilderForceAgentsConfig;
    const aliases = resolveCliBackendConfig("claude-cli", legacyCli)?.config.modelAliases ?? {};
    expect(aliases["claude-opus-5-5"]).toBe("opus");
    expect(aliases["opus-5.5"]).toBe("opus");
    expect(aliases["claude-sonnet-5-5"]).toBe("sonnet");
    expect(aliases["claude-haiku-5-5"]).toBe("haiku");
    // Older spellings the table always carried still resolve.
    expect(aliases["claude-opus-4-6"]).toBe("opus");
    expect(aliases["sonnet-4.0"]).toBe("sonnet");
    expect(aliases["haiku-3.5"]).toBe("haiku");
    // A family the CLI documents no word for is passed through as the full id.
    expect(aliases["claude-fable-5-1"]).toBeUndefined();
  });
});

describe("catalog-backed defaults (AVR-19)", () => {
  const cliOverride = (id: string, command: string) =>
    ({ agents: { defaults: { cliBackends: { [id]: { protocol: "cli", command } } } } }) satisfies BuilderForceAgentsConfig;

  it("regression: a catalog-only agent launches as ACP with no config", () => {
    expect(resolveCliBackendConfig("kimi")?.config).toMatchObject({ protocol: "acp", command: "kimi", args: ["acp"] });
    expect(resolveCliBackendConfig("gemini")?.config).toMatchObject({ protocol: "acp", command: "gemini", args: ["--experimental-acp"] });
  });

  it("regression: claude-cli and codex-cli default to the catalog's ACP adapters", () => {
    expect(resolveCliBackendConfig("claude-cli")?.config).toMatchObject({
      protocol: "acp",
      command: "npx",
      args: ["-y", "@zed-industries/claude-code-acp"],
    });
    expect(resolveCliBackendConfig("codex-cli")?.config).toMatchObject({
      protocol: "acp",
      command: "npx",
      args: ["-y", "@agentclientprotocol/codex-acp"],
    });
  });

  it("regression: protocol cli selects the legacy one-shot mode", () => {
    expect(resolveCliBackendConfig("claude-cli", cliOverride("claude-cli", "claude"))?.config.args?.[0]).toBe("-p");
    expect(resolveCliBackendConfig("codex-cli", cliOverride("codex-cli", "codex"))?.config.args?.[0]).toBe("exec");
  });

  it("regression: a pre-catalog override with no protocol keeps the CLI it customised", () => {
    const cfg = { agents: { defaults: { cliBackends: { "claude-cli": { command: "/opt/claude" } } } } } satisfies BuilderForceAgentsConfig;
    expect(resolveCliBackendConfig("claude-cli", cfg)?.config).toMatchObject({ command: "/opt/claude", output: "json" });
  });

  it("routes every built-in backend to the CLI runner without configuration", () => {
    for (const id of resolveCliBackendIds()) {
      expect(isCliProvider(id), id).toBe(true);
      expect(resolveCliBackendConfig(id)?.config.protocol, id).toBe("acp");
    }
  });

  it("keeps an explicitly configured API provider with a catalog name", () => {
    const cfg = { models: { providers: { kimi: { baseUrl: "https://example.com", models: [] } } } };
    expect(isCliProvider("kimi", cfg)).toBe(false);
  });

  it("keeps custom CLI commands free of catalog ACP arguments", () => {
    const cfg = { agents: { defaults: { cliBackends: { kimi: { command: "custom" } } } } };
    expect(resolveCliBackendConfig("kimi", cfg)?.config).toEqual({ command: "custom" });
    expect(resolveCliBackendConfig("kimi", cliOverride("kimi", "custom"))?.config.args).toBeUndefined();
  });

  it("regression: the runtime never launches itself as a backend", () => {
    expect(resolveCliBackendConfig("builderforce")).toBeNull();
  });
});
