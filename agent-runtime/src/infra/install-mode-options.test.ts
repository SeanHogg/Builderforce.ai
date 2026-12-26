import { describe, expect, it } from "vitest";
import {
  resolveInstallModeOptions,
  resolveTimedInstallModeOptions,
} from "./install-mode-options.js";

describe("install mode options", () => {
  it("defaults to a silent, non-dry-run install", () => {
    expect(resolveInstallModeOptions({})).toEqual({ logger: {}, mode: "install", dryRun: false });
  });

  it("keeps the caller's values", () => {
    const logger = { info: () => {} };
    const resolved = resolveInstallModeOptions({ logger, mode: "update", dryRun: true });
    expect(resolved.logger).toBe(logger);
    expect(resolved).toMatchObject({ mode: "update", dryRun: true });
  });

  it("adds a two minute timeout unless one is given", () => {
    expect(resolveTimedInstallModeOptions({}).timeoutMs).toBe(120_000);
    expect(resolveTimedInstallModeOptions({ timeoutMs: 5, mode: "update" })).toMatchObject({
      timeoutMs: 5,
      mode: "update",
    });
  });
});
