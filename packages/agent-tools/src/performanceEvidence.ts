/** Offline evidence only. Never execute the analyzed program, issue queries,
 * resolve artifact locations or return source snippets from diagnostics. */
type Row = Record<string,unknown>;
function row(value:unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected evidence object");
  return value as Row;
}
function list(value:unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 1024) throw new Error("Expected at most 1024 evidence rows");
  return value;
}

export function inspectPlan(input:unknown) {
  const roots = Array.isArray(input) ? list(input) : [input];
  const findings: { node:number; rule:string; advice:string }[] = [];
  let nodes = 0, fullScans = 0, executedNodes = 0;
  const stack = roots.map(value => row(value).Plan);
  while (stack.length) {
    const node = row(stack.pop());
    if (++nodes > 1024) throw new Error("Plan exceeds 1024 nodes");
    const kind = node["Node Type"];
    if (typeof kind !== "string" || !kind) throw new Error("Expected PostgreSQL JSON plan");
    const loops = node["Actual Loops"];
    if (loops !== undefined) {
      if (typeof loops !== "number" || !Number.isSafeInteger(loops) || loops < 0) throw new Error("Invalid loop count");
      if (loops > 0) executedNodes++;
    }
    if (kind === "Seq Scan" || kind === "Parallel Seq Scan") {
      fullScans++;
      if (findings.length < 64) findings.push({node:nodes,rule:"sequential-scan",advice:"Check table size and selectivity before considering an index."});
    }
    if (typeof loops === "number" && loops > 1 && kind.endsWith("Scan") && findings.length < 64)
      findings.push({node:nodes,rule:"repeated-scan",advice:"Inspect actual loops and rows for repeated join work."});
    if (node.Plans !== undefined) {
      const children = list(node.Plans);
      if (stack.length + nodes + children.length > 1024) throw new Error("Plan exceeds 1024 nodes");
      stack.push(...children);
    }
  }
  return { source:"postgres-plan",status:!nodes ? "unmeasured" : findings.length ? "review" : "pass",
    nodes, plannedSequentialScans:fullScans, executedNodes:executedNodes || undefined,findings };
}

// Match explicit performance diagnostics. User-supplied rule IDs support custom
// PHPStan extensions and organization-specific SARIF rules without trusting messages.
const rules = /^(?:CA18\d\d|PERF\d{3}|performance-[a-z-]+|clippy::(?:redundant_clone|unnecessary_to_owned|large_enum_variant|slow_vector_initialization|needless_collect|manual_contains|iter_nth|useless_vec))$/;
export function inspectDiagnostics(input:unknown) {
  const {format,report,ruleIds} = row(input);
  const extra = new Set(ruleIds === undefined ? [] : list(ruleIds));
  const findings: {rule:string;line?:number}[] = [];
  let inspected = 0, matches = 0;
  function accept(id:unknown,line:unknown) {
    if (++inspected > 1024) throw new Error("Too many diagnostics");
    if (typeof id !== "string" || id.length > 100 || !/^[\w:.-]+$/.test(id) || (!rules.test(id) && !extra.has(id))) return;
    matches++;
    if (matches <= 64) findings.push({rule:id,...(typeof line === "number" && Number.isSafeInteger(line) && line > 0 ? {line} : {})});
  }
  if (format === "sarif") {
    for (const run of list(row(report).runs)) for (const item of list(row(run).results ?? [])) {
      const entry = row(item);
      const location = list(entry.locations ?? [])[0];
      const physical = location ? row(row(location).physicalLocation ?? {}) : {};
      accept(entry.ruleId,row(physical.region ?? {}).startLine);
    }
  } else if (format === "clippy") {
    for (const item of list(report)) {
      const entry = row(item);
      if (entry.reason !== "compiler-message") continue;
      const msg = row(entry.message);
      const span = list(msg.spans ?? []).find(s => row(s).is_primary);
      accept(row(msg.code ?? {}).code,span ? row(span).line_start : undefined);
    }
  } else if (format === "ruff") {
    for (const item of list(report)) accept(row(item).code,row(row(item).location ?? {}).row);
  } else if (format === "phpstan") {
    for (const file of list(Object.values(row(row(report).files))))
      for (const item of list(row(file).messages)) accept(row(item).identifier,row(item).line);
  } else throw new Error("Invalid diagnostics format");
  // An empty export cannot attest which analyzers ran.
  return {source:"diagnostics", format, inspected, matches, truncated:matches > 64, findings,
    status:matches ? "review" : "unmeasured"};
}
