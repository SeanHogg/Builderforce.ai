import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchExecutionStepsPreference = vi.fn();
const writeExecutionStepsPreference = vi.fn();
vi.mock("../bfApi/executionStepsPreference", () => ({
  executionStepsOf: (msg: Record<string, unknown>) => (typeof msg.showExecutionSteps === "boolean" ? msg.showExecutionSteps : null),
  fetchExecutionStepsPreference: (...a: unknown[]) => fetchExecutionStepsPreference(...a),
  writeExecutionStepsPreference: (...a: unknown[]) => writeExecutionStepsPreference(...a),
}));

import { handlePreferenceMessage } from "./workspacePreferenceHandlers";

const respond = vi.fn();
const secrets = {};
const env = { ctx: { secrets }, hooks: {}, respond } as never;

beforeEach(() => {
  fetchExecutionStepsPreference.mockReset();
  writeExecutionStepsPreference.mockReset();
  respond.mockReset();
});

describe("handlePreferenceMessage (PRD 51 D1)", () => {
  it("ignores every other message", async () => {
    expect(await handlePreferenceMessage({ type: "failover.get", id: "1" }, env)).toBe(false);
    expect(respond).not.toHaveBeenCalled();
  });

  it("executionSteps.get answers the account's value, undefined when never chosen", async () => {
    fetchExecutionStepsPreference.mockResolvedValueOnce(false).mockResolvedValueOnce(undefined);
    expect(await handlePreferenceMessage({ type: "executionSteps.get", id: "1" }, env)).toBe(true);
    expect(respond).toHaveBeenLastCalledWith("1", true, { showExecutionSteps: false });
    await handlePreferenceMessage({ type: "executionSteps.get", id: "2" }, env);
    expect(respond).toHaveBeenLastCalledWith("2", true, { showExecutionSteps: undefined });
  });

  it("regression: executionSteps.set saves ONLY the changed key and answers the saved value", async () => {
    writeExecutionStepsPreference.mockResolvedValue(undefined);
    await handlePreferenceMessage({ type: "executionSteps.set", id: "3", showExecutionSteps: false } as never, env);
    expect(writeExecutionStepsPreference).toHaveBeenCalledWith(secrets, false);
    expect(respond).toHaveBeenCalledWith("3", true, { showExecutionSteps: false });
  });

  it("regression: a failed save or read ANSWERS the request with the error, so the webview request never hangs", async () => {
    writeExecutionStepsPreference.mockRejectedValue(new Error("HTTP 500"));
    await handlePreferenceMessage({ type: "executionSteps.set", id: "4", showExecutionSteps: true } as never, env);
    expect(respond).toHaveBeenCalledWith("4", false, undefined, expect.stringContaining("HTTP 500"));
    fetchExecutionStepsPreference.mockRejectedValue(new Error("401 signed out"));
    await handlePreferenceMessage({ type: "executionSteps.get", id: "5" }, env);
    expect(respond).toHaveBeenLastCalledWith("5", false, undefined, expect.stringContaining("401 signed out"));
  });

  it("a set with no boolean is answered with an error and writes nothing", async () => {
    await handlePreferenceMessage({ type: "executionSteps.set", id: "6" } as never, env);
    expect(writeExecutionStepsPreference).not.toHaveBeenCalled();
    expect(respond).toHaveBeenCalledWith("6", false, undefined, expect.stringContaining("boolean"));
  });
});
