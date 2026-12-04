import { describe, expect, it } from "vitest";
import { readFailureKind, tagReadFailure } from "./policyReadFailure";
import { PERSONAL_LOCAL_POLICY, snapshotMayGovern, snapshotPermitsOfflineRun, type PolicySnapshotValue } from "./policySnapshots";

describe("readFailureKind", () => {
  it("classifies undici `fetch failed` as unreachable", () => {
    expect(readFailureKind(new TypeError("fetch failed"))).toBe("unreachable");
  });
  it("finds the network code on the cause", () => {
    expect(readFailureKind(new TypeError("x", { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) }))).toBe("unreachable");
    expect(readFailureKind(Object.assign(new Error("dns"), { code: "ENOTFOUND" }))).toBe("unreachable");
  });
  it("classifies aborts and timeouts as unreachable", () => {
    expect(readFailureKind(Object.assign(new Error("aborted"), { name: "AbortError" }))).toBe("unreachable");
    expect(readFailureKind(new Error("request timed out"))).toBe("unreachable");
  });
  it("classifies HTTP 5xx as unreachable and 401/403 as refused", () => {
    expect(readFailureKind(Object.assign(new Error("x"), { status: 503 }))).toBe("unreachable");
    expect(readFailureKind(Object.assign(new Error("x"), { status: 401 }))).toBe("refused");
    expect(readFailureKind(Object.assign(new Error("x"), { status: 403 }))).toBe("refused");
    expect(readFailureKind(Object.assign(new Error("x"), { status: 404 }))).toBe("other");
  });
  it("honours a tag and defaults to other", () => {
    expect(readFailureKind(tagReadFailure(new Error("whatever"), "refused"))).toBe("refused");
    expect(readFailureKind(new Error("boom"))).toBe("other");
    expect(readFailureKind("string")).toBe("other");
  });
});

describe("snapshotMayGovern", () => {
  const snap = (over: Partial<PolicySnapshotValue["offlinePermissions"]> = {}, validUntil = "2020-01-02T00:00:00.000Z"): PolicySnapshotValue => ({
    ...PERSONAL_LOCAL_POLICY, scope: "tenant", fetchedAt: "2020-01-01T00:00:00.000Z", validUntil, offlinePermissions: { allowOfflineRuns: true, ...over },
  });
  const later = new Date("2021-01-01T00:00:00.000Z");
  it("regression: expired governs only when unreachable", () => {
    expect(snapshotMayGovern(snap(), "unreachable", later)).toBe(true);
    expect(snapshotMayGovern(snap(), "refused", later)).toBe(false);
    expect(snapshotMayGovern(snap(), "other", later)).toBe(false);
  });
  it("regression: allowOfflineRuns=false never governs", () => {
    expect(snapshotMayGovern(snap({ allowOfflineRuns: false }), "unreachable", later)).toBe(false);
  });
  it("a valid snapshot governs for any failure; snapshotPermitsOfflineRun keeps the strict rule", () => {
    const valid = snap({}, "2030-01-01T00:00:00.000Z");
    expect(snapshotMayGovern(valid, "refused", later)).toBe(true);
    expect(snapshotPermitsOfflineRun(snap(), later)).toBe(false);
  });
});
