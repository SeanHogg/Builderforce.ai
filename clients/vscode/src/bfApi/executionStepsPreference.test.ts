import { beforeEach, describe, expect, it, vi } from "vitest";

const authed = vi.fn();
vi.mock("./transport", () => ({ authed: (...a: unknown[]) => authed(...a) }));

import { executionStepsOf, fetchExecutionStepsPreference, writeExecutionStepsPreference } from "./executionStepsPreference";

const secrets = {} as never;

// Braces: an arrow that RETURNS the mock would make vitest call it as the teardown (and a rejected value would fail the test).
beforeEach(() => { authed.mockReset(); });

describe("execution steps preference (PRD 51 D1)", () => {
  it("reads the account's explicit choice, and undefined when never chosen (never a made-up true)", async () => {
    authed.mockResolvedValueOnce({ preferences: { showExecutionSteps: false } });
    expect(await fetchExecutionStepsPreference(secrets)).toBe(false);
    authed.mockResolvedValueOnce({ preferences: {} });
    expect(await fetchExecutionStepsPreference(secrets)).toBeUndefined();
  });

  it("regression: an unreadable account THROWS (the webview keeps its local fallback and reports it)", async () => {
    authed.mockRejectedValue(new Error("offline"));
    await expect(fetchExecutionStepsPreference(secrets)).rejects.toThrow("offline");
  });

  it("regression: saves a PARTIAL update of only showExecutionSteps", async () => {
    authed.mockResolvedValue({});
    await writeExecutionStepsPreference(secrets, true);
    expect(authed).toHaveBeenCalledWith(secrets, "/api/account/brain-preferences", expect.objectContaining({ method: "PUT", body: JSON.stringify({ showExecutionSteps: true }) }));
  });

  it("executionStepsOf reads only a boolean", () => {
    expect(executionStepsOf({ showExecutionSteps: false })).toBe(false);
    expect(executionStepsOf({ showExecutionSteps: "no" })).toBeNull();
    expect(executionStepsOf(undefined)).toBeNull();
  });
});
