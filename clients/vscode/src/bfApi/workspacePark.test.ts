import { afterEach, describe, expect, it, vi } from "vitest";
import { clearWorkspacePark, onWorkspaceParkChange, parkReasonOfUnavailable, recordWorkspacePark, workspacePark } from "./workspacePark";

afterEach(() => clearWorkspacePark());

describe("parkReasonOfUnavailable", () => {
  it("a network failure is unreachable", () => {
    expect(parkReasonOfUnavailable({ cause: "network" })).toBe("unreachable");
  });
  it.each([500, 502, 503, 429, 408])("HTTP %i is unreachable (retry later)", (status) => {
    expect(parkReasonOfUnavailable({ cause: "http", status })).toBe("unreachable");
  });
  it.each([400, 401, 404])("HTTP %i is an unexpected answer", (status) => {
    expect(parkReasonOfUnavailable({ cause: "http", status })).toBe("invalid_response");
  });
  it("regression: a session refused after a failed base refresh is a SIGN-IN reason, not a retry", () => {
    expect(parkReasonOfUnavailable({ cause: "unauthorized", status: 401 })).toBe("sign_in_required");
    expect(parkReasonOfUnavailable({ cause: "unauthorized", status: 403 })).toBe("sign_in_required");
  });
  it("an unusable body is an unexpected answer", () => {
    expect(parkReasonOfUnavailable({ cause: "invalid_body", status: 200 })).toBe("invalid_response");
  });
});

describe("the recorded park", () => {
  const park = { tenantId: 7, keyTenantId: 1, reason: "unreachable" as const };

  it("is readable once recorded and gone once cleared", () => {
    recordWorkspacePark(park, 1_000);
    expect(workspacePark()).toEqual({ ...park, since: 1_000 });
    clearWorkspacePark();
    expect(workspacePark()).toBeUndefined();
  });

  it("notifies on a change, and not on a repeat or a clear of nothing", () => {
    const seen = vi.fn();
    const off = onWorkspaceParkChange(seen);
    clearWorkspacePark();
    recordWorkspacePark(park, 1_000);
    recordWorkspacePark(park, 2_000);
    recordWorkspacePark({ ...park, reason: "invalid_response", status: 404 }, 3_000);
    clearWorkspacePark();
    off();
    expect(seen).toHaveBeenCalledTimes(3);
    expect(seen).toHaveBeenLastCalledWith(undefined);
  });

  it("a repeat keeps the first `since`", () => {
    recordWorkspacePark(park, 1_000);
    recordWorkspacePark(park, 2_000);
    expect(workspacePark()?.since).toBe(1_000);
  });
});
