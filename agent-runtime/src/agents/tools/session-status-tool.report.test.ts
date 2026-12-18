import { describe, expect, it, vi } from "vitest";

const { logCaughtError, loadSessionStoreMock, usageFailure } = vi.hoisted(() => ({
  logCaughtError: vi.fn(),
  loadSessionStoreMock: vi.fn(),
  usageFailure: new Error("usage endpoint 503"),
}));

vi.mock("../../logger.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../logger.js")>();
  return { ...actual, logCaughtError };
});

vi.mock("../../config/sessions.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../config/sessions.js")>();
  return {
    ...actual,
    loadSessionStore: (storePath: string) => loadSessionStoreMock(storePath),
    updateSessionStore: async () => undefined,
    resolveStorePath: () => "/tmp/main/sessions.json",
  };
});

vi.mock("../../config/config.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../config/config.js")>();
  return {
    ...actual,
    loadConfig: () => ({
      session: { mainKey: "main", scope: "per-sender" },
      agents: { defaults: { model: { primary: "anthropic/claude-opus-4-5" }, models: {} } },
    }),
  };
});

vi.mock("../model-catalog.js", () => ({
  loadModelCatalog: async () => [
    { provider: "anthropic", id: "claude-opus-4-5", name: "Opus", contextWindow: 200000 },
  ],
}));

vi.mock("../auth-profiles.js", () => ({
  ensureAuthProfileStore: () => ({ profiles: {} }),
  resolveAuthProfileDisplayLabel: () => undefined,
  resolveAuthProfileOrder: () => [],
}));

vi.mock("../model-auth.js", () => ({
  resolveEnvApiKey: () => null,
  getCustomProviderApiKey: () => null,
  resolveModelAuthMode: () => "api-key",
}));

vi.mock("../../infra/provider-usage.js", () => ({
  resolveUsageProviderId: () => "anthropic",
  loadProviderUsageSummary: async () => {
    throw usageFailure;
  },
  formatUsageWindowSummary: () => null,
  formatUsageSummaryLine: () => null,
}));

import { createSessionStatusTool } from "./session-status-tool.js";

describe("session_status usage failure reporting", () => {
  it("regression: a failed usage load is reported (debug) and the status card still renders", async () => {
    loadSessionStoreMock.mockReturnValue({ main: { sessionId: "s1", updatedAt: 10 } });

    const tool = createSessionStatusTool({ agentSessionKey: "main" });
    const result = await tool.execute("call-1", {});
    const details = result.details as { ok?: boolean; statusText?: string };

    expect(details.ok).toBe(true);
    expect(details.statusText).toContain("🧠 Model:");
    expect(details.statusText).not.toContain("📊 Usage:");
    expect(logCaughtError).toHaveBeenCalledWith(
      "agents/tools",
      usageFailure,
      "debug",
      "load anthropic usage for session_status",
    );
  });
});
