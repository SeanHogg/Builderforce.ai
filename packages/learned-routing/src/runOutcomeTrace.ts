/**
 * The run-outcome write-back's EFFICIENCY half: the run's own finished workflow spans (a bounded, numbers-only list the run
 * carried in its state) and the deterministic efficiency report its settle computed over them (`@builderforce/agent-tools/run-delta`
 * `analyzeRunEfficiency`). Both ride the final outcome payload ONCE per run, beside the §8.2 row, under these field names.
 *
 * The shapes are stated structurally here (this package stays dependency-free): a run-delta `EfficiencyReport` is assignable
 * to {@link RunOutcomeEfficiency}. {@link parseRunOutcomeEvidence} validates and BOUNDS both: a malformed span or finding is
 * dropped, an over-long list is cut at its cap, and a payload that does not hold is absent, never a rejected report. PURE.
 */

/**
 * The most spans one run carries. At the cap the run's collector counts one span in `spansDropped` for each that closes: the span
 * itself, or, when it covers its stage, an earlier operation, whose place it takes.
 *
 * A TYPICAL full trace is 4096 spans × ~70 B (`{"stage":"dispatch","op":"governance_check","ms":12,"startedAt":123456,"step":42}`)
 * ≈ 287 KB. The bounds the parse holds a payload to allow far more, though, so the caps alone do NOT keep a body under
 * {@link MAX_RUN_OUTCOME_BODY_BYTES}. The worst case those bounds admit:
 * - a span of two 64-char ids, two 17-digit times, an 8-digit step and turn and `model` ≈ 240 B, × 4096 ≈ 1 MB of trace;
 * - a finding of an id and an anchor of 400 chars, 32 identity members of 400 chars and 16 params of a 32-char key and a
 *   160-char value ≈ 17 KB, × {@link MAX_EFFICIENCY_ENTRIES} ≈ 4.4 MB;
 * - an unmeasured entry with 16 such params ≈ 3.5 KB, × 256 ≈ 0.9 MB, plus 256 measured ids ≈ 17 KB:
 * ≈ 6.3 MB in all. So the ONE client builder (`runOutcomeRequestOf`, agent-run) measures the serialized body, and over the limit it
 * drops the trace and the report WHOLE (the evidence is absent, never cut into something that looks complete) and still sends
 * the routing row.
 */
export const MAX_TRACE_SPANS = 4096;
/** The most findings / unmeasured entries / measured ids an efficiency report may carry on the wire. */
export const MAX_EFFICIENCY_ENTRIES = 256;
/**
 * The body limit of the client outcome door (`POST /llm/v1/run-outcome`): 1 MiB, well above a typical full trace and report, and
 * below the worst case the parse bounds admit (see {@link MAX_TRACE_SPANS}): a client never sends more (it drops the evidence
 * first), and a larger body is refused 413 before it is read.
 */
export const MAX_RUN_OUTCOME_BODY_BYTES = 1024 * 1024;
/** The most params one finding or unmeasured entry may carry. */
const MAX_PARAMS = 16;
/** The most members one finding identity may carry. */
const MAX_MEMBERS = 32;
/** A count above this is not a run's count: it is a broken client. The ONE bound every outcome-payload count is read with. */
export const COUNT_MAX = 10_000_000;
/** A span time above this (30 days, in ms) is not a span: it is a broken clock. */
const MS_MAX = 86_400_000 * 30;

/** A registry identifier (`kernel`, `model_request`, `efficiency.cardinality-exceeded`): never free text. */
const IDENTIFIER = /^[a-z][a-z0-9_.:-]{0,63}$/;
/** A finding location (`settle.store_save`, `run`, a module path) or a reason code. */
const LOCATION = /^[\w.:/@~-]{1,160}$/;
/** An identity string (an anchor or id composed by the rule's identity helper). */
const IDENTITY_TEXT_MAX = 400;

/**
 * One closed span of the run: the stage and operation ids from the workflow registry, and numbers only. The field names are
 * run-delta's efficiency span input (`TraceSpan`) exactly, so a trace is handed to the analyzer as it is, with no mapping.
 */
export interface CompactSpan {
  stage: string;
  op?: string;
  /** The span's duration. */
  ms: number;
  /** When the span opened, in ms after the run's first recorded span. */
  startedAt: number;
  /** The step the span belongs to. */
  step: number;
  turn?: number;
  /** The span is model-request time (not orchestration). */
  model?: true;
}

/** The run's trace as it is carried and delivered: its spans plus the counts the efficiency rules hold them to. Absent ⇒ not measured. */
export interface RunOutcomeTrace {
  spans: CompactSpan[];
  /** Closed spans the trace does not hold: one for each that closed once the collector held {@link MAX_TRACE_SPANS}. */
  spansDropped?: number;
  /** The run's real step count. */
  steps?: number;
  /** Step ATTEMPTS (a step re-entered after a tick ended before it advanced counts again): the step scope's allowance, never fewer than `steps`. */
  stepAttempts?: number;
  turns?: number;
  calls?: number;
  invocations?: number;
  /** The host's persisted telemetry writes for this run (only a host that counts them sets it). */
  telemetryWrites?: number;
}

export type RunOutcomeParams = Record<string, string | number>;

export interface RunOutcomeEfficiencyFinding {
  ruleId: string;
  location: string;
  severity: string;
  confidence: string;
  params: RunOutcomeParams;
  identity: { id: string; anchor: string; anchorKind: string; members: string[] };
}

export interface RunOutcomeEfficiencyGap {
  ruleId: string;
  reason: string;
  location?: string;
  params?: RunOutcomeParams;
}

/** The efficiency report (`@builderforce/agent-tools/run-delta` `EfficiencyReport`), as the wire carries it. */
export interface RunOutcomeEfficiency {
  findings: RunOutcomeEfficiencyFinding[];
  measured: string[];
  unmeasured: RunOutcomeEfficiencyGap[];
}

/** The optional efficiency fields of an outcome payload. */
export interface RunOutcomeEvidence {
  trace?: RunOutcomeTrace;
  efficiency?: RunOutcomeEfficiency;
}

/** A plain JSON object (not null, not an array): the ONE check the trace contract and its consumers read a payload with. */
export const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** A run's count: a non-negative integer within {@link COUNT_MAX}; undefined otherwise (absent, never 0). */
export const count = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= COUNT_MAX ? v : undefined);
const millis = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MS_MAX ? v : undefined);
const identifier = (v: unknown): string | undefined => (typeof v === 'string' && IDENTIFIER.test(v) ? v : undefined);
const location = (v: unknown): string | undefined => (typeof v === 'string' && LOCATION.test(v) ? v : undefined);
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined);

/** One span, or null when it does not hold. */
export function compactSpanOf(v: unknown): CompactSpan | null {
  if (!isRecord(v)) return null;
  const stage = identifier(v.stage);
  const ms = millis(v.ms);
  const startedAt = millis(v.startedAt);
  const step = count(v.step);
  if (!stage || ms === undefined || startedAt === undefined || step === undefined) return null;
  const op = v.op === undefined ? undefined : identifier(v.op);
  if (v.op !== undefined && !op) return null;
  const turn = v.turn === undefined ? undefined : count(v.turn);
  if (v.turn !== undefined && turn === undefined) return null;
  const span: CompactSpan = { stage, ms, startedAt, step };
  if (op) span.op = op;
  if (turn !== undefined) span.turn = turn;
  if (v.model === true) span.model = true;
  return span;
}

/** A span list, its malformed entries dropped and cut at {@link MAX_TRACE_SPANS}; null when it is not a list. */
export function compactSpansOf(v: unknown): CompactSpan[] | null {
  if (!Array.isArray(v)) return null;
  const spans: CompactSpan[] = [];
  for (const entry of v) {
    if (spans.length >= MAX_TRACE_SPANS) break;
    const span = compactSpanOf(entry);
    if (span) spans.push(span);
  }
  return spans;
}

const TRACE_COUNTS = ['spansDropped', 'steps', 'stepAttempts', 'turns', 'calls', 'invocations', 'telemetryWrites'] as const satisfies readonly (keyof RunOutcomeTrace)[];

/** A trace, or undefined when it does not hold. */
export function parseRunOutcomeTrace(v: unknown): RunOutcomeTrace | undefined {
  if (!isRecord(v)) return undefined;
  const spans = compactSpansOf(v.spans);
  if (!spans) return undefined;
  const trace: RunOutcomeTrace = { spans };
  // Entries past the cap, and malformed ones, were not kept: they are counted as dropped, never silently lost.
  const cut = Array.isArray(v.spans) ? v.spans.length - spans.length : 0;
  for (const key of TRACE_COUNTS) {
    const c = count(v[key]);
    if (c !== undefined) trace[key] = c;
  }
  if (cut > 0) trace.spansDropped = (trace.spansDropped ?? 0) + cut;
  return trace;
}

function params(v: unknown): RunOutcomeParams | undefined {
  if (!isRecord(v)) return undefined;
  const entries = Object.entries(v);
  if (entries.length > MAX_PARAMS) return undefined;
  const out: RunOutcomeParams = {};
  for (const [key, value] of entries) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(key)) return undefined;
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'string' && value.length <= 160) out[key] = value;
    else return undefined;
  }
  return out;
}

function identity(v: unknown): RunOutcomeEfficiencyFinding['identity'] | undefined {
  if (!isRecord(v) || !Array.isArray(v.members) || v.members.length > MAX_MEMBERS) return undefined;
  const id = text(v.id, IDENTITY_TEXT_MAX);
  const anchor = text(v.anchor, IDENTITY_TEXT_MAX);
  const anchorKind = identifier(v.anchorKind);
  const members = v.members.flatMap((m) => (text(m, IDENTITY_TEXT_MAX) ? [m as string] : []));
  if (!id || !anchor || !anchorKind || members.length !== v.members.length) return undefined;
  return { id, anchor, anchorKind, members };
}

function finding(v: unknown): RunOutcomeEfficiencyFinding | undefined {
  if (!isRecord(v)) return undefined;
  const ruleId = identifier(v.ruleId);
  const at = location(v.location);
  const severity = identifier(v.severity);
  const confidence = identifier(v.confidence);
  const p = params(v.params);
  const id = identity(v.identity);
  return ruleId && at && severity && confidence && p && id ? { ruleId, location: at, severity, confidence, params: p, identity: id } : undefined;
}

function gap(v: unknown): RunOutcomeEfficiencyGap | undefined {
  if (!isRecord(v)) return undefined;
  const ruleId = identifier(v.ruleId);
  const reason = location(v.reason);
  if (!ruleId || !reason) return undefined;
  const at = v.location === undefined ? undefined : location(v.location);
  const p = v.params === undefined ? undefined : params(v.params);
  if ((v.location !== undefined && !at) || (v.params !== undefined && !p)) return undefined;
  return { ruleId, reason, ...(at ? { location: at } : {}), ...(p ? { params: p } : {}) };
}

/** The first {@link MAX_EFFICIENCY_ENTRIES} entries of a list that hold. */
function bounded<T>(v: unknown, of: (entry: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: T[] = [];
  for (const entry of v) {
    if (out.length >= MAX_EFFICIENCY_ENTRIES) break;
    const parsed = of(entry);
    if (parsed !== undefined) out.push(parsed);
  }
  return out;
}

/** An efficiency report, or undefined when it does not hold. */
export function parseRunOutcomeEfficiency(v: unknown): RunOutcomeEfficiency | undefined {
  if (!isRecord(v)) return undefined;
  const findings = bounded(v.findings, finding);
  const measured = bounded(v.measured, identifier);
  const unmeasured = bounded(v.unmeasured, gap);
  return findings && measured && unmeasured ? { findings, measured, unmeasured } : undefined;
}

/**
 * The trace and efficiency fields of a payload, each kept only when it holds, bounded by {@link MAX_TRACE_SPANS} and
 * {@link MAX_EFFICIENCY_ENTRIES}. The ONE parse every host's evidence passes before it is stored: the client door's raw body and
 * the cloud run's delivered evidence alike. PURE; never throws.
 */
export function parseRunOutcomeEvidence(b: unknown): RunOutcomeEvidence {
  if (!isRecord(b)) return {};
  const trace = parseRunOutcomeTrace(b.trace);
  const efficiency = parseRunOutcomeEfficiency(b.efficiency);
  return { ...(trace ? { trace } : {}), ...(efficiency ? { efficiency } : {}) };
}
