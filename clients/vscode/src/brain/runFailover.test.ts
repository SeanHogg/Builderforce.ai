import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { hostFailoverPolicy, runFailoverPolicy, runPickFallback } from "./runFailover";

const surface = { data: [{ id: "plan/m" }], byo: { models: [{ id: "or/a", vendor: "openrouter" }, { id: "or/b", vendor: "openrouter" }] } };
const on = (failoverModels: string[]) => ({ autoSelectOnFailover: true, failoverModels });

describe("regression: the run's pickFallbackModel comes from the funding policy (PRD 51 D3)", () => {
  it("a platform-funded run keeps the host's own selector; a strict one has none", () => {
    const policy = runFailoverPolicy({ model: "plan/m" }, surface, on([]));
    expect(policy.mode).toBe("internal");
    expect(runPickFallback(policy, { modelStrict: false }, null)).toBeTypeOf("function");
    expect(runPickFallback(policy, { modelStrict: true }, null)).toBeUndefined();
  });
  it("a picked own-account model has no fallback until the person opts in with a list", () => {
    expect(runPickFallback(runFailoverPolicy({ model: "or/a" }, surface, { autoSelectOnFailover: false, failoverModels: ["or/b"] }), { modelStrict: true }, null)).toBeUndefined();
    const pick = runPickFallback(runFailoverPolicy({ model: "or/a" }, surface, on(["or/b"])), { modelStrict: true }, null)!;
    expect(pick([])).toBe("or/b");
    expect(pick(["or/b"])).toBeUndefined();
  });
  it("hostFailoverPolicy: the transport's per-call policy is the run's policy", () => {
    const ask = hostFailoverPolicy(surface, on(["or/b"]));
    expect(ask({ model: "or/a" })).toEqual(runFailoverPolicy({ model: "or/a" }, surface, on(["or/b"])));
    expect(ask({ model: "or/a" }).mode).toBe("auto-select");
    expect(ask({ routingMode: "byo_pool" }).mode).toBe("auto-select");
  });
  it("regression: an OpenRouter pick with auto-select off does NOT fall to Auto (the transport stops)", () => {
    const off = hostFailoverPolicy(surface, { autoSelectOnFailover: false, failoverModels: ["or/b"] });
    expect(off({ model: "or/a" })).toEqual({ mode: "none", candidates: [], notify: false });
  });
  it("regression: a platform-funded failover is silent (internal, notify false)", () => {
    const policy = hostFailoverPolicy(surface, on([]))({ model: "plan/m" });
    expect(policy).toEqual({ mode: "internal", candidates: [], notify: false });
  });
  it("regression: the VSIX transport hands the shared stream a failoverPolicy (PRD 51 D3)", () => {
    const src = (file: string) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    expect(src("models/modelRouting.ts")).toContain("...(failoverPolicy ? { failoverPolicy } : {})");
    expect(src("brain/runModelSetup.ts")).toContain("hostFailoverPolicy(surface, failoverSettings)");
  });
  it("the BYO pool stops unless opted in", () => {
    expect(runPickFallback(runFailoverPolicy({ routingMode: "byo_pool" }, surface, on([])), { modelStrict: false }, null)).toBeDefined();
    expect(runPickFallback(runFailoverPolicy({ routingMode: "byo_pool" }, surface, { autoSelectOnFailover: false, failoverModels: [] }), { modelStrict: false }, null)).toBeUndefined();
  });
});
