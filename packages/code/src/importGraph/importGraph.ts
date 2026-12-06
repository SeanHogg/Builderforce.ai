/**
 * importGraph.ts — the repository's import graph from already-resolved imports: one module per source file, its
 * dependencies classified, every edge inside a cycle flagged, and the layer rules checked. Pure: the parsing and the
 * module resolution are the Node half's (`./node`), so this runs in a test or a Worker on any input.
 *
 * Cycles come in two kinds:
 *   • runtime: the cycle exists in the emitted JavaScript (no type-only import in it); `circular`;
 *   • type-only: the cycle closes only through `import type` / `export type` edges, which compile away, so it couples
 *     the modules' types but never their load order; `typeOnlyCycle`, never `circular`.
 *
 * The report keeps the field names the analysis readers already parse (`modules[].dependencies[]` with `resolved`,
 * `circular`, `cycle`, `couldNotResolve`, `dependencyTypes`; `summary.violations`), so a snapshot stored before this
 * graph replaced dependency-cruiser still reads the same way.
 */

/** One import as the parser saw it, before resolution. */
export interface ImportRef {
  /** The specifier as written (`./a.js`, `node:fs`, `@scope/pkg/sub`). */
  module: string;
  /** Every binding is a type (`import type`, `export type … from`, or only `type` specifiers): erased at compile time. */
  typeOnly: boolean;
  /** `import('…')` with a literal specifier. */
  dynamic: boolean;
}

/**
 * Where an import leads: a file of this repository (`local`, `resolved` is its root-relative path), an installed package
 * (`npm`), a Node built-in (`core`), or nowhere. A relative or absolute specifier that resolves nowhere is a hole in the
 * graph (`unresolved-local`); a bare package that is not installed only loses an external edge (`unresolved-npm`).
 */
export type ImportTarget =
  | { kind: "local"; resolved: string }
  | { kind: "npm" | "core" | "unresolved-local" | "unresolved-npm" };

export type ResolvedImport = ImportRef & ImportTarget;

export interface SourceFileImports {
  /** Root-relative, `/`-separated. */
  source: string;
  imports: readonly ResolvedImport[];
}

/** A path matcher: `path` is a regex source the file must match, `pathNot` one it must not. */
export interface LayerPathMatch {
  path: string;
  pathNot?: string;
}

/** A forbidden edge: an import from a file matching `from` to a file matching `to` breaks the rule. */
export interface LayerRule {
  name: string;
  comment?: string;
  severity: "error" | "warn" | "info";
  from: LayerPathMatch;
  to: LayerPathMatch;
}

/** The graph's configuration file: the layer rules and the paths left out of the walk. */
export interface ImportGraphConfig {
  forbidden?: readonly LayerRule[];
  options?: { exclude?: { path?: string } };
}

export interface ImportGraphDependency {
  module: string;
  /** The root-relative file for a local import; the specifier otherwise. */
  resolved: string;
  dependencyTypes: string[];
  /** A relative or absolute import that resolves to no file: the local graph has a hole. */
  couldNotResolve: boolean;
  coreModule: boolean;
  dynamic: boolean;
  typeOnly: boolean;
  /** In a runtime cycle. */
  circular: boolean;
  /** In a cycle that closes only through type-only edges. */
  typeOnlyCycle: boolean;
  /** The cycle's members (sorted), when the edge is in one. */
  cycle?: string[];
}

export interface ImportGraphModule {
  source: string;
  dependencies: ImportGraphDependency[];
}

export interface ImportGraphViolation {
  type: "dependency";
  from: string;
  to: string;
  rule: { name: string; severity: LayerRule["severity"] };
}

export interface ImportGraphReport {
  modules: ImportGraphModule[];
  summary: {
    violations: ImportGraphViolation[];
    totalCruised: number;
    totalDependenciesCruised: number;
    /** Runtime cycles and type-only cycles, counted apart. */
    cycles: { runtime: number; typeOnly: number };
    /** Bare package specifiers that are not installed (external edges lost; the local graph is still complete). */
    unresolvedPackages: string[];
  };
}

/** Strongly connected components with more than one member (Tarjan, iterative: a deep import chain cannot overflow the stack). */
export function cyclicComponents(nodes: readonly string[], edges: ReadonlyMap<string, readonly string[]>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const out: string[][] = [];
  let next = 0;
  for (const root of nodes) {
    if (index.has(root)) continue;
    const work: Array<{ node: string; i: number }> = [{ node: root, i: 0 }];
    index.set(root, next); low.set(root, next); next++;
    stack.push(root); onStack.add(root);
    while (work.length > 0) {
      const frame = work[work.length - 1]!;
      const targets = edges.get(frame.node) ?? [];
      if (frame.i < targets.length) {
        const to = targets[frame.i++]!;
        if (!index.has(to)) {
          index.set(to, next); low.set(to, next); next++;
          stack.push(to); onStack.add(to);
          work.push({ node: to, i: 0 });
        } else if (onStack.has(to)) {
          low.set(frame.node, Math.min(low.get(frame.node)!, index.get(to)!));
        }
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent) low.set(parent.node, Math.min(low.get(parent.node)!, low.get(frame.node)!));
      if (low.get(frame.node) === index.get(frame.node)) {
        const members: string[] = [];
        for (;;) {
          const m = stack.pop()!;
          onStack.delete(m);
          members.push(m);
          if (m === frame.node) break;
        }
        if (members.length > 1) out.push(members.sort());
      }
    }
  }
  return out;
}

/** Each node's component (by members), for the nodes in a cyclic one. */
function componentOf(components: readonly string[][]): Map<string, string[]> {
  const of = new Map<string, string[]>();
  for (const members of components) for (const m of members) of.set(m, members);
  return of;
}

function adjacency(files: readonly SourceFileImports[], include: (dep: ResolvedImport) => boolean): Map<string, string[]> {
  const edges = new Map<string, string[]>();
  for (const f of files) {
    const targets = new Set<string>();
    for (const dep of f.imports) if (dep.kind === "local" && dep.resolved !== f.source && include(dep)) targets.add(dep.resolved);
    edges.set(f.source, [...targets]);
  }
  return edges;
}

function dependencyTypes(dep: ResolvedImport): string[] {
  const base = dep.kind === "local" || dep.kind === "unresolved-local" ? "local" : dep.kind === "core" ? "core" : "npm";
  return [base, ...(dep.typeOnly ? ["type-only"] : []), ...(dep.dynamic ? ["dynamic-import"] : [])];
}

type CompiledRule = { rule: LayerRule; from: RegExp; fromNot?: RegExp; to: RegExp; toNot?: RegExp };

function compileRules(rules: readonly LayerRule[]): CompiledRule[] {
  return rules.map((rule) => ({
    rule,
    from: new RegExp(rule.from.path), ...(rule.from.pathNot ? { fromNot: new RegExp(rule.from.pathNot) } : {}),
    to: new RegExp(rule.to.path), ...(rule.to.pathNot ? { toNot: new RegExp(rule.to.pathNot) } : {}),
  }));
}

const matches = (re: RegExp, not: RegExp | undefined, path: string): boolean => re.test(path) && !(not && not.test(path));

/** The report for `files` under `rules`. Deterministic: modules and dependencies keep the input order, violations are sorted. */
export function buildImportGraphReport(files: readonly SourceFileImports[], rules: readonly LayerRule[] = []): ImportGraphReport {
  const nodes = new Set<string>(files.map((f) => f.source));
  for (const f of files) for (const dep of f.imports) if (dep.kind === "local") nodes.add(dep.resolved);
  const ordered = [...nodes];
  const runtime = componentOf(cyclicComponents(ordered, adjacency(files, (d) => !d.typeOnly)));
  const all = componentOf(cyclicComponents(ordered, adjacency(files, () => true)));
  const compiled = compileRules(rules);
  const violations: ImportGraphViolation[] = [];
  const unresolvedPackages = new Set<string>();
  const runtimeCycles = new Set<string[]>();
  const typeCycles = new Set<string[]>();
  let edgesCount = 0;

  const modules: ImportGraphModule[] = files.map((f) => ({
    source: f.source,
    dependencies: f.imports.map((dep): ImportGraphDependency => {
      edgesCount++;
      if (dep.kind === "unresolved-npm") unresolvedPackages.add(dep.module);
      const local = dep.kind === "local" ? dep.resolved : undefined;
      const sameRuntime = local !== undefined && local !== f.source && runtime.get(f.source) !== undefined && runtime.get(f.source) === runtime.get(local);
      const sameAll = local !== undefined && local !== f.source && all.get(f.source) !== undefined && all.get(f.source) === all.get(local);
      // An edge is in a runtime cycle only when it is itself a runtime edge; a type-only edge between two members of a
      // runtime cycle does not close it.
      const circular = sameRuntime && !dep.typeOnly;
      const typeOnlyCycle = sameAll && !sameRuntime;
      const cycle = circular ? runtime.get(f.source) : typeOnlyCycle ? all.get(f.source) : undefined;
      if (circular) runtimeCycles.add(runtime.get(f.source)!);
      if (typeOnlyCycle) typeCycles.add(all.get(f.source)!);
      if (local !== undefined) {
        for (const c of compiled) {
          if (matches(c.from, c.fromNot, f.source) && matches(c.to, c.toNot, local)) {
            violations.push({ type: "dependency", from: f.source, to: local, rule: { name: c.rule.name, severity: c.rule.severity } });
          }
        }
      }
      return {
        module: dep.module,
        resolved: local ?? dep.module,
        dependencyTypes: dependencyTypes(dep),
        // Only a hole in the LOCAL graph: an uninstalled package loses an external edge, which the graph never draws.
        couldNotResolve: dep.kind === "unresolved-local",
        coreModule: dep.kind === "core",
        dynamic: dep.dynamic,
        typeOnly: dep.typeOnly,
        circular,
        typeOnlyCycle,
        ...(cycle ? { cycle: [...cycle] } : {}),
      };
    }),
  }));
  const key = (v: ImportGraphViolation) => `${v.rule.name}\u0000${v.from}\u0000${v.to}`;
  const unique = [...new Map(violations.map((v) => [key(v), v])).values()].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  return {
    modules,
    summary: {
      violations: unique,
      totalCruised: nodes.size,
      totalDependenciesCruised: edgesCount,
      cycles: { runtime: runtimeCycles.size, typeOnly: typeCycles.size },
      unresolvedPackages: [...unresolvedPackages].sort(),
    },
  };
}
