import { inspectSource } from "./jsPerformance.js";
import type { SourceTreeParse } from "./treePerformance.js";

export type Operation = { scope: string; line: number; operation: string; cost: string; iterations: number };
export type Finding = { scope: string; line: number; rule: string; advice: string };
export interface SourceReport {
  truncated: boolean;
  scopes: { name: string; line: number; modeledGrowth: string }[];
  operations: Operation[];
  findings: Finding[];
}
type Analyzer = {
  language: string;
  extensions: string[];
  aliases?: string[];
  engine: string;
  /** Reads through the host's {@link SourceTreeParse}: unmeasured on a host that binds none. */
  needsParser?: true;
  inspect(source: string, parse?: SourceTreeParse): Promise<SourceReport | undefined> | SourceReport | undefined;
};
function tree(language: string, extensions: string[], aliases?: string[]): Analyzer {
  return { language, extensions, aliases, engine: "tree-sitter", needsParser: true,
    async inspect(source,parse) {
      if (!parse) return undefined;
      const { analyzeTree } = await import("./treePerformance.js");
      return analyzeTree(extensions[0]!,source,parse);
    } };
}
const registry: Analyzer[] = [
  { language:"typescript",extensions:["ts","tsx","mts","cts"],engine:"babel",inspect:inspectSource },
  { language:"javascript",extensions:["js","jsx","mjs","cjs"],engine:"babel",inspect:inspectSource },
  tree("rust",["rs"]), tree("php",["php","phtml"]), tree("python",["py","pyi"]),
  tree("csharp",["cs","csx"],["c#",".net","dotnet"]),
  { language:"sql",extensions:["sql"],engine:"sql-structural",async inspect(source) {
    const { inspectSql } = await import("./sqlPerformance.js");
    return inspectSql(source);
  } },
  tree("java",["java"]), tree("go",["go"],["golang"]),
  tree("c",["c"]), tree("cpp",["cpp","cc","cxx","h","hpp","hh","hxx"],["c++"]),
];
const byExtension = new Map(registry.flatMap(a => a.extensions.map(ext => [ext,a] as const)));
const byName = new Map(registry.flatMap(a => [a.language,...a.extensions,...a.aliases ?? []].map(key => [key,a] as const)));
function detect(path: string) {
  return byExtension.get(/\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? "");
}
export function supportsPerformancePath(path: string) { return detect(path) !== undefined; }

const assumptions = "Structural estimates only. Each traversal has size n. Unknown calls, recursion, data-dependent bounds and execution plans excluded.";
/** `parse` is the host's tree parser (`CapabilityProvider.sourceTreeParse`). Without it only JS, TS and SQL are analyzed. */
export async function compareSource(source: string, before?: string, path?: string, language = "auto", parse?: SourceTreeParse) {
  if (source.length > 64000 || (before?.length ?? 0) > 64000) throw new Error("Source exceeds 64000 characters");
  const name = language.toLowerCase();
  const analyzer = name === "auto" ? (path === undefined ? registry[0] : detect(path)) : byName.get(name);
  const metadata = { source:"static", language:analyzer?.language, engine:analyzer?.engine, assumptions };
  const report = await analyzer?.inspect(source,parse);
  const baseline = before === undefined || !report ? undefined : await analyzer?.inspect(before,parse);
  if (!report || (before !== undefined && !baseline)) {
    return { ...metadata, status:"unmeasured", reason: !analyzer ? "Unknown language" : analyzer.needsParser && !parse
      ? "Not analyzed. This host has no parser for " + analyzer.language : "Unsupported syntax or parser unavailable",
      truncated:false, scopes:[], operations:[], findings:[], added:[] };
  }
  const counts = new Map<string,number>();
  const key = (f: Finding) => JSON.stringify([f.scope,f.rule]);
  for (const f of baseline?.findings ?? []) counts.set(key(f),(counts.get(key(f)) ?? 0)+1);
  const added = report.findings.filter(f => {
    const left = counts.get(key(f)) ?? 0;
    counts.set(key(f),left-1);
    return left <= 0;
  });
  return { ...metadata, status: report.truncated || baseline?.truncated ? "unmeasured" : added.length ? "review" : "pass",
    ...report, ...(baseline ? { added } : {}) };
}
