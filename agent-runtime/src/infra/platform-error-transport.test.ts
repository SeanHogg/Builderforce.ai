import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn(async (_error: unknown, _report: unknown) => undefined));
const enabled = vi.hoisted(() => vi.fn(() => true));
const transports = vi.hoisted(() => [] as Array<(r: Record<string, unknown>) => void>);

vi.mock("./platform-error-reporter.js", () => ({
  sendRuntimeErrorReport: send,
  isPlatformErrorReportingEnabled: enabled,
}));
vi.mock("../logging/file.js", () => ({
  registerLogTransport: (t: (r: Record<string, unknown>) => void) => {
    transports.push(t);
    return () => undefined;
  },
}));
vi.mock("../logging/redact.js", () => ({
  redactSensitiveText: (s: string) => s.replace(/sk-[a-z0-9]+/g, "***"),
}));

import { installPlatformErrorTransport } from "./platform-error-transport.js";

let clock = Date.now();

const record = (level: string, message: string, meta?: Record<string, unknown>) => ({
  ...(meta ? { 0: meta, 1: message } : { 0: message }),
  _meta: { logLevelName: level },
});

describe("installPlatformErrorTransport", () => {
  let emit: (r: Record<string, unknown>) => void;
  beforeEach(() => {
    vi.useFakeTimers();
    // Each test starts a fresh rate-limit window (module state persists across tests).
    clock += 10 * 60_000;
    vi.setSystemTime(clock);
    send.mockClear();
    enabled.mockReturnValue(true);
    transports.length = 0;
    installPlatformErrorTransport("/ws");
    emit = transports[0];
  });
  afterEach(() => vi.useRealTimers());

  it("forwards ERROR records once", () => {
    emit(record("ERROR", "boom", { subsystem: "x", stack: "at y" }));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("ignores warnings and runs nothing when reporting is disabled", () => {
    emit(record("WARN", "meh"));
    enabled.mockReturnValue(false);
    emit(record("ERROR", "boom"));
    expect(send).not.toHaveBeenCalled();
  });

  it("drops reports past the per-minute budget", () => {
    for (let i = 0; i < 31; i += 1) {
      emit(record("ERROR", `e${i}`));
    }
    expect(send).toHaveBeenCalledTimes(30);
  });

  it("redacts secrets in the message", () => {
    emit(record("ERROR", "failed with sk-abc123"));
    const err = send.mock.calls[0]?.[0] as Error;
    expect(err.message).toBe("failed with ***");
  });
});
