import { describe, expect, it, vi } from "vitest";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { decideTenantStageModel, ensureTenantModelReady, routeTenantPick, tenantCandidatesForRole } from "./tenantRoleModels";
import type { TenantRoutingEntry } from "./tenantRouting";

// Route tests inject their own span sink. The live poster requires the extension host.
vi.mock("../hostBfi/ownModelSpanPoster", () => ({ postOwnModelSpan: vi.fn() }));

/**
 * The editor's role decision for the tenant's own models: the shared predicate picks the
 * candidates, an unnamed stage takes the first, every decision with a candidate records
 * `own_model.route`, and a `downloadable` tenant model is fetched before its first decode.
 */
const TRACE = "b".repeat(32);
const CODE: TenantRoutingEntry = { ref: "local/bfi/tenant-a1", artifactId: "a1", roles: ["code"], promoted: true, traceId: TRACE };
const UNPROMOTED: TenantRoutingEntry = { ref: "local/bfi/tenant-a2", artifactId: "a2", roles: ["code"], promoted: false };
const PLAN: TenantRoutingEntry = { ref: "local/bfi/tenant-a3", artifactId: "a3", roles: ["plan"], promoted: true };

/** `ready` = the refs on this machine's disk (default: every entry's); `offers` records what was offered. */
function deps(entries: TenantRoutingEntry[], ready?: Set<string>) {
  const spans: OwnModelSpan[] = [];
  const offers: Array<{ ref: string; role: string }> = [];
  let now = 1_000;
  return {
    spans,
    offers,
    deps: {
      entries: () => entries,
      isReady: (ref: string) => (ready ? ready.has(ref) : true),
      offer: (ref: string, role: string) => offers.push({ ref, role }),
      postSpan: (span: OwnModelSpan) => spans.push(span),
      clock: () => (now += 5),
      random: () => 0.5,
    },
  };
}

describe("tenantCandidatesForRole", () => {
  it("regression: only promoted rows opted into the role are candidates (the shared predicate)", () => {
    expect(tenantCandidatesForRole([UNPROMOTED, CODE, PLAN], "code")).toEqual([CODE]);
    expect(tenantCandidatesForRole([UNPROMOTED, CODE, PLAN], "review")).toEqual([]);
  });
});

describe("decideTenantStageModel", () => {
  it("an unnamed stage runs on the first routable tenant model, and the route span records it", () => {
    const { spans, deps: d } = deps([UNPROMOTED, CODE]);
    expect(decideTenantStageModel("code", undefined, d)).toBe(CODE.ref);
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({
      kind: "own_model.route",
      traceId: TRACE,
      model: CODE.ref,
      attributes: { role: "code", candidates: CODE.ref, chosen: CODE.ref, reason: "tenant_model_ranked_first", host: "vsix" },
    });
    expect(spans[0]!.attributes["decisionMs"]).toBe(spans[0]!.durationMs);
    expect(spans[0]!.attributes["missingMetrics"]).toBeUndefined();
  });

  it("regression: a named stage keeps its model; the span says the tenant model was outranked", () => {
    const { spans, deps: d } = deps([CODE]);
    expect(decideTenantStageModel("code", "claude-sonnet-5-5", d)).toBe("claude-sonnet-5-5");
    expect(spans[0]!.attributes).toMatchObject({ chosen: "claude-sonnet-5-5", reason: "outranked", candidates: `claude-sonnet-5-5,${CODE.ref}` });
  });

  it("no tenant candidate: the stage is unchanged and no span is sent", () => {
    const { spans, deps: d } = deps([UNPROMOTED, PLAN]);
    expect(decideTenantStageModel("code", undefined, d)).toBeUndefined();
    expect(decideTenantStageModel("code", "x", d)).toBe("x");
    expect(spans).toEqual([]);
  });

  it("regression: a row without a trace gets ONE minted trace, the same across calls", () => {
    const { spans, deps: d } = deps([PLAN]);
    decideTenantStageModel("plan", undefined, d);
    decideTenantStageModel("plan", "claude-sonnet-5-5", d);
    expect(spans).toHaveLength(2);
    expect(spans[0]!.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(spans[1]!.traceId).toBe(spans[0]!.traceId);
  });

  it("regression: a row that is not downloaded is never routed — no span, the stage is unchanged", () => {
    const { spans, offers, deps: d } = deps([CODE], new Set());
    expect(decideTenantStageModel("code", undefined, d)).toBeUndefined();
    expect(decideTenantStageModel("code", "claude-sonnet-5-5", d)).toBe("claude-sonnet-5-5");
    expect(spans).toEqual([]);
    expect(offers).toEqual([{ ref: CODE.ref, role: "code" }]); // only the unnamed stage offers
  });

  it("regression: the next ready row takes the stage while a better one is only offered (no download in setup)", () => {
    const second: TenantRoutingEntry = { ...CODE, ref: "local/bfi/tenant-a9", artifactId: "a9" };
    const { spans, offers, deps: d } = deps([CODE, second], new Set([second.ref]));
    expect(decideTenantStageModel("code", undefined, d)).toBe(second.ref);
    expect(offers).toEqual([]);
    expect(spans[0]).toMatchObject({ model: second.ref, attributes: { chosen: second.ref } });
  });

  it("regression: the route span is posted after the final decision, with the model actually chosen", () => {
    const { spans, deps: d } = deps([CODE]);
    expect(decideTenantStageModel("code", undefined, d)).toBe(CODE.ref);
    expect(spans).toHaveLength(1);
    expect(spans[0]!.attributes["chosen"]).toBe(CODE.ref);
  });

  it("regression: the same decision for a stage is recorded ONCE per session, a changed one again", () => {
    const entries: TenantRoutingEntry[] = [CODE];
    const { spans, deps: d } = deps(entries);
    for (let run = 0; run < 3; run++) expect(decideTenantStageModel("code", undefined, d)).toBe(CODE.ref);
    expect(spans).toHaveLength(1);
    // A setting now names the stage: a new decision, recorded.
    decideTenantStageModel("code", "claude-sonnet-5-5", d);
    expect(spans).toHaveLength(2);
    // Another stage is its own decision.
    entries.push({ ...PLAN, roles: ["plan", "code"] });
    decideTenantStageModel("plan", undefined, d);
    expect(spans).toHaveLength(3);
    // Back to the first decision: it changed again, so it is recorded again.
    decideTenantStageModel("code", undefined, d);
    expect(spans).toHaveLength(4);
    decideTenantStageModel("code", undefined, d);
    expect(spans).toHaveLength(4);
  });
});

describe("routeTenantPick", () => {
  const isTenantRef = (ref: string) => ref.startsWith("local/bfi/tenant-");
  const pick = { model: CODE.ref, inferenceMode: "hybrid" as const };

  it("regression: a Hybrid tenant pick that could not be downloaded is unavailable ('not downloaded') and answered with Auto", async () => {
    const log = vi.fn();
    const route = await routeTenantPick(pick, { turn: true }, { isTenantRef, ensureModel: async () => "failed", log });
    expect(route).toEqual({ ...pick, pickUnavailable: { model: CODE.ref, detail: "not downloaded" } });
    expect(log).toHaveBeenCalledWith(expect.stringContaining("could not be downloaded"));
  });

  it("a Specific pick that could not be downloaded keeps its choice (the gateway route as it stands)", async () => {
    const specific = { ...pick, inferenceMode: "specific" as const };
    expect(await routeTenantPick(specific, { turn: true }, { isTenantRef, ensureModel: async () => "cancelled", log: vi.fn() })).toBe(specific);
  });

  it("a ready pick, or a resolve that is not a turn, routes on as before (nothing fetched off a turn)", async () => {
    const ensureModel = vi.fn(async () => "cached" as const);
    expect(await routeTenantPick(pick, { turn: true }, { isTenantRef, ensureModel, log: vi.fn() })).toBeUndefined();
    ensureModel.mockClear();
    expect(await routeTenantPick(pick, {}, { isTenantRef, ensureModel, log: vi.fn() })).toBeUndefined();
    expect(ensureModel).not.toHaveBeenCalled();
  });
});

describe("ensureTenantModelReady", () => {
  const isTenantRef = (ref: string) => ref.startsWith("local/bfi/tenant-");

  it("regression: a downloadable tenant model is downloaded before its first decode", async () => {
    const ensureModel = vi.fn(async () => "downloaded" as const);
    expect(await ensureTenantModelReady(CODE.ref, { isTenantRef, ensureModel })).toBe(true);
    expect(ensureModel).toHaveBeenCalledWith(CODE.ref);
  });

  it("a cached tenant model is ready; a failed or cancelled download is not", async () => {
    expect(await ensureTenantModelReady(CODE.ref, { isTenantRef, ensureModel: async () => "cached" })).toBe(true);
    expect(await ensureTenantModelReady(CODE.ref, { isTenantRef, ensureModel: async () => "failed" })).toBe(false);
    expect(await ensureTenantModelReady(CODE.ref, { isTenantRef, ensureModel: async () => "cancelled" })).toBe(false);
    expect(await ensureTenantModelReady(CODE.ref, { isTenantRef, ensureModel: async () => "unavailable" })).toBe(false);
  });

  it("anything that is not a tenant model is never fetched here", async () => {
    const ensureModel = vi.fn(async () => "downloaded" as const);
    expect(await ensureTenantModelReady("local/bfi/bonsai-4b", { isTenantRef, ensureModel })).toBe(true);
    expect(await ensureTenantModelReady(undefined, { isTenantRef, ensureModel })).toBe(true);
    expect(ensureModel).not.toHaveBeenCalled();
  });
});
