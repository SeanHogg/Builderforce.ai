import { describe, expect, it } from "vitest";
import { buildImportGraphReport, cyclicComponents, type ResolvedImport, type SourceFileImports } from "./importGraph";

const local = (resolved: string, opts: Partial<ResolvedImport> = {}): ResolvedImport =>
  ({ module: `./${resolved}`, typeOnly: false, dynamic: false, kind: "local", resolved, ...opts }) as ResolvedImport;
const file = (source: string, ...imports: ResolvedImport[]): SourceFileImports => ({ source, imports });
const dep = (report: ReturnType<typeof buildImportGraphReport>, from: string, to: string) =>
  report.modules.find((m) => m.source === from)!.dependencies.find((d) => d.resolved === to)!;

describe("cyclicComponents", () => {
  it("finds every component of two or more, each sorted, and ignores acyclic chains", () => {
    const edges = new Map([["a", ["b"]], ["b", ["c"]], ["c", ["a"]], ["d", ["e"]], ["e", []], ["f", ["g"]], ["g", ["f"]]]);
    expect(cyclicComponents(["a", "b", "c", "d", "e", "f", "g"], edges).sort()).toEqual([["a", "b", "c"], ["f", "g"]]);
  });

  it("does not overflow the stack on a 50,000-file import chain", () => {
    const n = 50_000;
    const nodes = Array.from({ length: n }, (_, i) => `f${i}`);
    const edges = new Map(nodes.map((x, i) => [x, i + 1 < n ? [`f${i + 1}`] : ["f0"]] as const));
    expect(cyclicComponents(nodes, edges)[0]).toHaveLength(n);
  });
});

describe("buildImportGraphReport", () => {
  it("flags a runtime cycle on its edges, with the sorted members", () => {
    const report = buildImportGraphReport([file("a.ts", local("b.ts")), file("b.ts", local("a.ts")), file("c.ts", local("a.ts"))]);
    expect(dep(report, "a.ts", "b.ts")).toMatchObject({ circular: true, typeOnlyCycle: false, cycle: ["a.ts", "b.ts"] });
    expect(dep(report, "c.ts", "a.ts")).toMatchObject({ circular: false, typeOnlyCycle: false });
    expect(report.summary.cycles).toEqual({ runtime: 1, typeOnly: 0 });
  });

  it("regression: a cycle that closes only through `import type` is type-only, never circular (it compiles away)", () => {
    const report = buildImportGraphReport([file("a.ts", local("b.ts")), file("b.ts", local("a.ts", { typeOnly: true }))]);
    expect(dep(report, "a.ts", "b.ts")).toMatchObject({ circular: false, typeOnlyCycle: true, cycle: ["a.ts", "b.ts"] });
    expect(dep(report, "b.ts", "a.ts")).toMatchObject({ circular: false, typeOnlyCycle: true, dependencyTypes: ["local", "type-only"] });
    expect(report.summary.cycles).toEqual({ runtime: 0, typeOnly: 1 });
  });

  it("a type-only edge inside a runtime cycle is neither: the cycle exists without it", () => {
    const report = buildImportGraphReport([file("a.ts", local("b.ts")), file("b.ts", local("a.ts"), local("a.ts", { typeOnly: true, module: "./a-types" }))]);
    const typeEdge = report.modules[1]!.dependencies[1]!;
    expect(typeEdge).toMatchObject({ circular: false, typeOnlyCycle: false });
    expect(report.summary.cycles).toEqual({ runtime: 1, typeOnly: 0 });
  });

  it("classifies npm, core and unresolved imports; only a LOCAL hole sets couldNotResolve", () => {
    const report = buildImportGraphReport([file("a.ts",
      { module: "zod", typeOnly: false, dynamic: false, kind: "npm" },
      { module: "node:fs", typeOnly: false, dynamic: false, kind: "core" },
      { module: "./gone.js", typeOnly: false, dynamic: false, kind: "unresolved-local" },
      { module: "not-installed", typeOnly: false, dynamic: true, kind: "unresolved-npm" },
    )]);
    const [npm, core, hole, missing] = report.modules[0]!.dependencies;
    expect(npm).toMatchObject({ resolved: "zod", dependencyTypes: ["npm"], couldNotResolve: false });
    expect(core).toMatchObject({ coreModule: true, dependencyTypes: ["core"] });
    expect(hole).toMatchObject({ couldNotResolve: true, dependencyTypes: ["local"] });
    expect(missing).toMatchObject({ couldNotResolve: false, dependencyTypes: ["npm", "dynamic-import"] });
    expect(report.summary.unresolvedPackages).toEqual(["not-installed"]);
    expect(report.summary).toMatchObject({ totalCruised: 1, totalDependenciesCruised: 4 });
  });

  it("reports each layer-rule violation once, sorted, honouring pathNot", () => {
    const rules = [{ name: "kg-layer-domain-to-infra", severity: "error" as const, from: { path: "^src/domain/" }, to: { path: "^src/infra/", pathNot: "^src/infra/ports/" } }];
    const report = buildImportGraphReport([
      file("src/domain/a.ts", local("src/infra/db.ts"), local("src/infra/db.ts", { module: "../infra/db" }), local("src/infra/ports/p.ts")),
      file("src/infra/db.ts"),
    ], rules);
    expect(report.summary.violations).toEqual([
      { type: "dependency", from: "src/domain/a.ts", to: "src/infra/db.ts", rule: { name: "kg-layer-domain-to-infra", severity: "error" } },
    ]);
  });

  it("keeps the field names the analysis readers parse (modules[].dependencies[].resolved/circular, summary.violations)", () => {
    const report = buildImportGraphReport([file("a.ts", local("b.ts"))]);
    expect(Object.keys(report)).toEqual(["modules", "summary"]);
    expect(report.modules[0]).toEqual({ source: "a.ts", dependencies: [expect.objectContaining({ resolved: "b.ts", circular: false, couldNotResolve: false })] });
  });
});
