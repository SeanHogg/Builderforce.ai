import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sinks = vi.hoisted(() => ({
  debug: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));

vi.mock("./logging/subsystem.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./logging/subsystem.js")>()),
  createSubsystemLogger: () => sinks,
}));

// The shared test setup may already have loaded logging.ts, so import it fresh against the mock.
let logCaughtError: typeof import("./logging.js").logCaughtError;
let logRejection: typeof import("./logging.js").logRejection;
let resetLoggerCache: typeof import("./logging.js").resetLoggerCache;

beforeAll(async () => {
  vi.resetModules();
  ({ logCaughtError, logRejection, resetLoggerCache } = await import("./logging.js"));
});

describe("logCaughtError", () => {
  beforeEach(() => {
    resetLoggerCache();
    sinks.debug.mockClear();
    sinks.warn.mockClear();
    sinks.error.mockClear();
  });

  it("keeps name and stack as meta and prefixes the context", () => {
    const err = new TypeError("boom");
    logCaughtError("x", err, "warn", "ctx");
    expect(sinks.warn).toHaveBeenCalledWith("ctx: boom", {
      errorName: "TypeError",
      stack: err.stack,
      subsystem: "x",
    });
  });

  it("stringifies non-Error values and defaults to error level", () => {
    logCaughtError("x", "plain");
    expect(sinks.error).toHaveBeenCalledWith("plain", { subsystem: "x" });
  });
});

describe("logRejection", () => {
  beforeEach(() => {
    resetLoggerCache();
    sinks.debug.mockClear();
  });

  it("logs at debug level with the context", () => {
    logRejection("x", "ctx")(new Error("nope"));
    expect(sinks.debug).toHaveBeenCalledTimes(1);
    expect(sinks.debug.mock.calls[0][0]).toBe("ctx: nope");
  });
});
