import { inspectDiagnostics, inspectPlan } from "./performanceEvidence.js";
import { compareSource } from "./sourcePerformance.js";
import type { SourceTreeParse } from "./treePerformance.js";
import { measureEvents } from "./performanceMeter.js";
import { runtimeFindings } from "./scan/runtimePerformance.mjs";
import { ToolRegistry } from "./registry.js";
import { defineTool } from "./tool.js";

const metrics = ["operations", "allocatedBytes", "retainedBytes", "repeatedQueries", "fullScans", "cacheHits", "cacheMisses", "peakConcurrency", "dbQueries", "dbWrites", "telemetryWrites", "peakBytes", "promptBytes", "tokens",
  "modelTurns", "toolCalls", "retries", "reReads", "compactions", "latencyMs"] as const;
type Metric = typeof metrics[number];
export type PerformanceCounters = Partial<Record<Metric, number>>;
type Sample = PerformanceCounters & { size: number };
const curves = {
  constant: (_n: number) => 1,
  log: (n: number) => Math.log2(n),
  linear: (n: number) => n,
  nLogN: (n: number) => n * Math.log2(n),
};
type Growth = keyof typeof curves;
type Limit = { max?: number; growth?: Growth };
const maxSamples = 32;

const sampleSchema = { type: "array", minItems: 1, maxItems: maxSamples, items: {
      type: "object", required: ["size"], additionalProperties: false,
      properties: { size: { type: "integer", minimum: 2 }, ...Object.fromEntries(metrics.map(k =>
        [k, { type: k === "latencyMs" ? "number" : "integer", minimum: 0 }])) },
    } };

const count = { type: "integer", minimum: 0 };
const name = { type: "string", minLength: 1, maxLength: 128 };
const work = { type: "object", additionalProperties: false, required: ["bytes", "steps"], properties: { bytes: count, steps: count } };

export const performanceSchema = {
  type: "object", additionalProperties: false,
  description: "Use {} for fixed registry probes, {current:true,limits:{modelTurns:{max:4}}} for live counters, or samples and limits for measured workloads. Growth checks all pairs at 3+ sizes spanning 10x with positive bases, 15% slack and +1 for counts. Missing evidence is unmeasured.",
  properties: {
    runtime: {
      type: "object", additionalProperties: false,
      description: "Pass the metrics from the Agent Tools runtime scan to check startup module limits and detect any increase in filtered query bytes or steps.",
      properties: {
        startup: { type: "object", additionalProperties: false, required: ["name", "modules", "limit"], properties: { name, modules: count, limit: count } },
        queries: { type: "array", maxItems: 32, items: { type: "object", additionalProperties: false,
          required: ["name", "small", "large"], properties: { name, small: work, large: work } } },
      },
    },
    membership: { type: "boolean", description: "Use true to compare scan, binary search and Set membership on fixed misses." },
    current: { type: "boolean" },
    plan: { description:"PostgreSQL EXPLAIN JSON object or array", type:["object","array"] },
    diagnostics: { type:"object", required:["format","report"], properties:{ format:{type:"string",enum:["sarif","clippy","ruff","phpstan"]},report:{type:["array","object"]},ruleIds:{type:"array",items:{type:"string"}} } },
    path: { type:"string", maxLength:1024, description:"Filename for detection only. Supply source." },
    language: { type:"string", description:"auto, TypeScript, JavaScript, Rust, PHP, Python, C#, SQL, Java, Go, C or C++" },
    source: { type: "string", maxLength: 64000, description: "Source for static complexity, collections, memory, DB, caching and concurrency review. Optional before source." },
    before: { type: "string", maxLength: 64000 },
    events: { type: "array", minItems: 1, maxItems: 4096, items: { type: "array", minItems: 1, maxItems: 2, items: { type: ["string","integer"] } },
      description: "Complete instrumented stream with limits. Tuples [allocate/free,bytes], [query/write,shapeId], or [op/scan/hit/miss/start/end]." },
    samples: sampleSchema,
    baseline: { ...sampleSchema, description: "Matched sizes for comparison. Every supplied baseline metric must stay at or below baseline except cacheHits (higher is better)." },
    limits: { type: "object", propertyNames: { enum: metrics }, additionalProperties: {
      type: "object", additionalProperties: false, properties: {
        max: { type: "number", minimum: 0 }, growth: { type: "string", enum: Object.keys(curves) },
      },
    } },
  },
};

function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(k => !keys.includes(k))) throw new Error("Invalid performance fields");
  return value as Record<string, unknown>;
}

function amount(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

function parseSamples(raw: unknown): Sample[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > maxSamples) throw new Error("Expected 1 to 32 samples");
  const samples = raw.map(row => {
    const sample = object(row, ["size", ...metrics]);
    for (const [key, value] of Object.entries(sample)) {
      if (!amount(value) || (key !== "latencyMs" && !Number.isSafeInteger(value))) throw new Error("Invalid measurement: " + key);
    }
    if (typeof sample.size !== "number" || sample.size < 2) throw new Error("Size must be an integer >= 2");
    return sample as Sample;
  }).sort((a, b) => a.size - b.size);
  if (new Set(samples.map(s => s.size)).size !== samples.length) throw new Error("Duplicate sample size");
  return samples;
}

function evaluate(samples: (PerformanceCounters & { size?: number })[], limits: unknown, current = false) {
  const rules = object(limits, metrics);
  const checks = [];
  for (const metric of metrics) {
    if (!Object.hasOwn(rules, metric)) continue;
    const rule = object(rules[metric], ["growth", "max"]);
    if (rule.max !== undefined && !amount(rule.max)) throw new Error("Invalid maximum");
    if (rule.growth !== undefined && (current || typeof rule.growth !== "string" || !Object.hasOwn(curves, rule.growth))) {
      throw new Error("Invalid growth limit or no workload sizes");
    }
    const { max, growth } = rule as Limit;
    if (max === undefined && growth === undefined) throw new Error("Empty limit");
    const first = samples[0]!, last = samples[samples.length - 1]!;
    const incomplete = samples.some(sample => !amount(sample[metric])) ||
      (!!growth && (samples.length < 3 || last.size! < first.size! * 10 ||
        samples.slice(0,-1).some(sample => sample[metric] === 0)));
    const breaches = [];
    // The minimum earlier value/f(size) gives the tightest of all pairwise
    // ceilings. Keep its size so callers can reproduce the offending pair.
    let minimum = Infinity;
    let baseSize: number | undefined;
    for (const sample of samples) {
      const value = sample[metric];
      if (!amount(value)) continue;
      const scale = growth && !incomplete ? curves[growth](sample.size!) : 1;
      const ceiling = minimum * scale * 1.15 + (metric === "latencyMs" ? 0 : 1);
      const allowed = Math.min(max ?? Infinity, ceiling);
      if ((max !== undefined && value > max) || (value > ceiling && value - ceiling > Number.EPSILON * value * 4)) {
        breaches.push({ ...(current ? {} : { size: sample.size }), value, allowed,
          ...(ceiling === allowed && baseSize !== undefined ? {baseSize} : {}) });
      }
      if (growth && !incomplete && value / scale < minimum) {
        minimum = value / scale;
        baseSize = sample.size;
      }
    }
    checks.push({ metric, max, growth, breaches, status: breaches.length ? "fail" : incomplete ? "unmeasured" : "pass" });
  }
  if (!checks.length) throw new Error("Specify at least one performance limit");
  const status = checks.some(c => c.status === "fail") ? "fail" : checks.some(c => c.status === "unmeasured") ? "unmeasured" : "pass";
  return { status, checks };
}

// Count definition reads across the real registry. Fixture setup is outside the measured region.
function registryProbes() {
  const lookup: Sample[] = [], filtering: Sample[] = [];
  for (const size of [100, 1000, 10000]) {
    let names = 0, requirements = 0;
    const registry = new ToolRegistry();
    for (let i = 0; i < size; i++) {
      const def = defineTool({ name: "probe_" + i, description: "", parameters: { type: "object" },
        requires: ["static-check"], execute: async () => ({ data: {} }) });
      registry.register({ ...def, get name() { names++; return def.name; },
        get requires() { requirements++; return def.requires; } });
    }
    names = requirements = 0;
    const last = "probe_" + (size - 1);
    if (registry.get(last)?.name !== last || registry.get("absent") !== undefined) throw new Error("Lookup mismatch");
    lookup.push({ size, operations: names });
    requirements = 0;
    if (registry.toolsForCapabilities(new Set(["static-check"])).length !== size) throw new Error("Catalog mismatch");
    filtering.push({ size, operations: requirements });
  }
  const probes = [
    { name: "lookup.nameReads", samples: lookup, ...evaluate(lookup, { operations: { growth: "constant", max: 1 } }) },
    { name: "catalog.requirementReads", samples: filtering, ...evaluate(filtering, { operations: { growth: "linear" } }) },
  ];
  return { source: "registry", status: probes.every(p => p.status === "pass") ? "pass" : "fail", probes };
}

export function measurePerformance(input: unknown, counters?: () => PerformanceCounters | undefined) {
  const request = object(input, ["current", "samples", "limits"]);
  if (request.current !== undefined && typeof request.current !== "boolean") throw new Error("Invalid current flag");
  if (request.current) {
    if (request.samples !== undefined) throw new Error("Cannot mix live and supplied samples");
    const measured = counters?.() ?? {};
    return { source: "current", measured, ...evaluate([measured], request.limits, true) };
  }
  if (!Object.keys(request).length) return registryProbes();
  const samples = parseSamples(request.samples);
  return { source: "supplied", samples, ...evaluate(samples, request.limits) };
}

function runtimeReport(metrics: unknown) {
  const findings = runtimeFindings(metrics, "runtime").map(({ ruleId, target, actual, limit }) =>
    ({ rule: ruleId, target, actual, limit }));
  return { source: "runtime", status: findings.length ? "fail" : "pass", findings, total: findings.length };
}

/** Shared async entry for the runtime and pipeline bench. `parse` is the host's tree parser (see `compareSource`). */
export async function analyzePerformance(input: unknown, counters?: () => PerformanceCounters | undefined, parse?: SourceTreeParse) {
  if (!input || typeof input !== "object") return measurePerformance(input,counters);
  if ("runtime" in input) {
    return runtimeReport(object(input, ["runtime"]).runtime);
  }
  if ("plan" in input) return inspectPlan(object(input,["plan"]).plan);
  if ("diagnostics" in input) return inspectDiagnostics(object(input,["diagnostics"]).diagnostics);
  if ("membership" in input) {
    if (object(input,["membership"]).membership !== true) throw new Error("Expected membership true");
    return membershipProbe();
  }
  if ("source" in input) {
    const { source,before,path,language } = object(input,["source","before","path","language"]);
    if (path !== undefined && (typeof path !== "string" || path.length > 1024)) throw new Error("Invalid path");
    if (language !== undefined && typeof language !== "string") throw new Error("Invalid language");
    if (typeof source !== "string" || (before !== undefined && typeof before !== "string")) throw new Error("Invalid source");
    return compareSource(source,before,path,language,parse);
  }
  if ("events" in input) {
    const { events,limits } = object(input,["events","limits"]);
    const measured = measureEvents(events);
    return { source: "events", measured, ...evaluate([measured],limits,true) };
  }
  if ("baseline" in input) {
    const request = object(input,["samples","baseline","limits"]);
    const samples = parseSamples(request.samples);
    const baseline = parseSamples(request.baseline);
    if (samples.length !== baseline.length || samples.some((s,i) => s.size !== baseline[i]!.size)) throw new Error("Expected matching sample sizes");
    const checks = request.limits === undefined ? [] : evaluate(samples,request.limits).checks;
    const changes = baseline.flatMap((row,i) => metrics.flatMap(metric => {
      const previous = row[metric], value = samples[i]![metric];
      if (previous === undefined) return [];
      const delta = value === undefined ? undefined : value - previous;
      return [{ size: row.size, metric, previous, value, delta, status: delta === undefined ? "unmeasured" :
        (metric === "cacheHits" ? delta < 0 : delta > 0) ? "fail" : "pass" }];
    }));
    const all = [...changes,...checks];
    const status = all.some(c => c.status === "fail") ? "fail" : !changes.length || all.some(c => c.status === "unmeasured") ? "unmeasured" : "pass";
    return { source: "comparison", status, changes, checks };
  }
  return measurePerformance(input,counters);
}

// One missed lookup per row. Sorted input is supplied, Set construction is charged.
// Count comparisons and hash API operations separately, never equate them with time.
function membershipProbe() {
  const scan: Sample[] = [], binary: Sample[] = [], indexed: Sample[] = [];
  for (const size of [16,64,256]) {
    const rows = Array.from({length:size},(_,i) => i);
    let comparisons = 0, probes = 0, hashOps = 0;
    const index = new Set<number>();
    for (const x of rows) { index.add(x); hashOps++; }
    for (let id = -size; id < 0; id++) {
      const found = rows.some(x => { comparisons++; return x === id; });
      let left = 0, right = size - 1, match = false;
      while (left <= right) {
        const mid = Math.floor((left + right)/2);
        const diff = rows[mid]! - id;
        probes++;
        if (diff === 0) { match = true; break; }
        if (diff > 0) right = mid - 1;
        else left = mid + 1;
      }
      hashOps++;
      if (found || match !== found || index.has(id) !== found) throw new Error("Fixture mismatch");
    }
    scan.push({size,operations:comparisons});
    binary.push({size,operations:probes});
    indexed.push({size,operations:hashOps});
  }
  return { source:"membership", status:"pass", scan, binary, indexed,
    units:"n misses below minimum. Scan and binary count comparisons on sorted input. Set counts n inserts and n lookups, retaining n entries." };
}
