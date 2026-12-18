/**
 * The environment's selection advertises its whole allowlist: the limit is the allowlist itself, so the one selector (which holds
 * required tools to the limit on every surface) never trims it.
 */
import { describe, expect, it } from "vitest";
import { selectToolsForTurn } from "@builderforce/agent-run";
import { createEnvCapabilities } from "./envCapabilities.js";
import { ENV_TOOL_KEYS, type EnvironmentToolPort } from "./envContract.js";

describe("createEnvCapabilities selection", () => {
  it("regression: the env path still advertises every allowlisted tool through the one selector", () => {
    const { platform } = createEnvCapabilities({ port: { call: async () => ({ ok: true, result: {} }) } as unknown as EnvironmentToolPort, allowlist: ENV_TOOL_KEYS, runId: "run-1" });
    const schemas = platform.schemas({ rungs: {} });
    const { selection } = platform;
    expect(selection.limit).toBeGreaterThanOrEqual(schemas.length);
    const selected = selectToolsForTurn(schemas, { query: selection.query, limit: selection.limit, required: [...selection.required] }).tools;
    expect(selected.map((t) => t.function.name)).toEqual(schemas.map((t) => t.function.name));
  });
});
