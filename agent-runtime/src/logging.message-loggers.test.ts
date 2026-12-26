import { afterEach, describe, expect, it, vi } from "vitest";
import { danger, info, success, warn } from "./globals.js";
import { logError, logInfo, logSuccess, logWarn, resetLogger, setLoggerOverride } from "./logging.js";
import type { RuntimeEnv } from "./runtime.js";

describe("message loggers", () => {
  afterEach(() => {
    resetLogger();
    setLoggerOverride(null);
  });

  it("regression: a custom runtime gets each level's own style on the right stream", () => {
    setLoggerOverride({ level: "silent" });
    const runtime = { log: vi.fn(), error: vi.fn(), exit: vi.fn() } satisfies RuntimeEnv;

    logInfo("web: a", runtime);
    logWarn("b", runtime);
    logSuccess("c", runtime);
    logError("d", runtime);

    expect(runtime.log.mock.calls).toEqual([[info("web: a")], [warn("b")], [success("c")]]);
    expect(runtime.error.mock.calls).toEqual([[danger("d")]]);
  });
});
