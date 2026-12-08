import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchFailoverSettings = vi.fn();
const writeFailoverSettings = vi.fn();
const logLine = vi.fn();
vi.mock("../bfApi/failoverPreferences", () => ({
  failoverPatchOf: (msg: Record<string, unknown>) => ({ autoSelectOnFailover: msg.autoSelectOnFailover }),
  applyFailoverPatch: (patch: Record<string, unknown>) => ({ autoSelectOnFailover: false, failoverModels: [], ...patch }),
  fetchFailoverSettings: (...a: unknown[]) => fetchFailoverSettings(...a),
  writeFailoverSettings: (...a: unknown[]) => writeFailoverSettings(...a),
}));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: (...a: unknown[]) => logLine(...a) }));

import { handleFailoverMessage } from "./workspaceFailoverHandlers";

const respond = vi.fn();
const env = { ctx: { secrets: {} }, hooks: {}, respond } as never;

beforeEach(() => {
  fetchFailoverSettings.mockReset();
  writeFailoverSettings.mockReset();
  logLine.mockReset();
  respond.mockReset();
});

describe("handleFailoverMessage (PRD 51 D3)", () => {
  it("ignores every other message", async () => {
    expect(await handleFailoverMessage({ type: "copy" }, env)).toBe(false);
    expect(respond).not.toHaveBeenCalled();
  });

  it("failover.get answers the saved settings", async () => {
    fetchFailoverSettings.mockResolvedValue({ autoSelectOnFailover: true, failoverModels: [] });
    expect(await handleFailoverMessage({ type: "failover.get", id: "1" }, env)).toBe(true);
    expect(respond).toHaveBeenCalledWith("1", true, { autoSelectOnFailover: true, failoverModels: [] });
  });

  it("failover.set saves, then answers the saved value", async () => {
    writeFailoverSettings.mockResolvedValue(undefined);
    fetchFailoverSettings.mockResolvedValue({ autoSelectOnFailover: true, failoverModels: [] });
    await handleFailoverMessage({ type: "failover.set", id: "2", autoSelectOnFailover: true } as never, env);
    expect(writeFailoverSettings).toHaveBeenCalled();
    expect(respond).toHaveBeenCalledWith("2", true, expect.anything());
  });

  it("regression: a failed save ANSWERS the request with the error, so the webview request never hangs", async () => {
    writeFailoverSettings.mockRejectedValue(new Error("HTTP 500"));
    await handleFailoverMessage({ type: "failover.set", id: "3", autoSelectOnFailover: true } as never, env);
    expect(respond).toHaveBeenCalledWith("3", false, undefined, expect.stringContaining("HTTP 500"));
  });

  it("regression: a failed READ answers with the error (the webview's read-error path is reachable), not a default OFF", async () => {
    fetchFailoverSettings.mockRejectedValue(new Error("401 signed out"));
    await handleFailoverMessage({ type: "failover.get", id: "4" }, env);
    expect(respond).toHaveBeenCalledWith("4", false, undefined, expect.stringContaining("401 signed out"));
  });

  it("regression: a successful save followed by a failed re-read answers with the value just written, and reports it", async () => {
    writeFailoverSettings.mockResolvedValue(undefined);
    fetchFailoverSettings.mockRejectedValue(new Error("offline"));
    await handleFailoverMessage({ type: "failover.set", id: "5", autoSelectOnFailover: true } as never, env);
    expect(respond).toHaveBeenCalledWith("5", true, { autoSelectOnFailover: true, failoverModels: [] });
    expect(logLine).toHaveBeenCalledWith(expect.stringContaining("offline"));
  });
});
