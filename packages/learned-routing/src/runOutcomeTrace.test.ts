import { describe, expect, it } from 'vitest';
import {
  COUNT_MAX, MAX_EFFICIENCY_ENTRIES, MAX_TRACE_SPANS, compactSpanOf, count, parseRunOutcomeEfficiency, parseRunOutcomeEvidence, parseRunOutcomeTrace,
} from './runOutcomeTrace.js';
import { parseRunOutcomeTelemetry } from './runOutcomeTelemetry.js';

const span = (over: Record<string, unknown> = {}) => ({ stage: 'kernel', op: 'model_request', ms: 12, startedAt: 3, step: 0, model: true, ...over });
const finding = (over: Record<string, unknown> = {}) => ({
  ruleId: 'efficiency.cardinality-exceeded', location: 'kernel.model_request', severity: 'error', confidence: 'high',
  params: { observed: 2, allowed: 1, scope: 'turn' },
  identity: { id: 'abc', anchor: 'kernel.model_request', anchorKind: 'symbol', members: ['kernel.model_request'] },
  ...over,
});

describe('compactSpanOf', () => {
  it('keeps a well-formed span with only its declared fields', () => {
    expect(compactSpanOf({ ...span(), extra: 'x' })).toEqual(span());
  });

  it('rejects a span with a missing or malformed field', () => {
    for (const bad of [null, 'x', span({ stage: 'has space' }), span({ ms: -1 }), span({ ms: Number.NaN }), span({ step: 1.5 }), span({ op: '' }), span({ turn: -2 }), span({ startedAt: undefined })]) {
      expect(compactSpanOf(bad)).toBeNull();
    }
  });
});

describe('parseRunOutcomeTrace', () => {
  it('keeps the spans and every valid count', () => {
    expect(parseRunOutcomeTrace({ spans: [span()], steps: 1, turns: 1, calls: 0, invocations: 1, telemetryWrites: 4 }))
      .toEqual({ spans: [span()], steps: 1, turns: 1, calls: 0, invocations: 1, telemetryWrites: 4 });
  });

  it('is undefined without a span list', () => {
    for (const bad of [undefined, null, {}, { spans: 'x' }, []]) expect(parseRunOutcomeTrace(bad)).toBeUndefined();
  });

  it('drops a count that is not a non-negative integer (absent, never 0)', () => {
    expect(parseRunOutcomeTrace({ spans: [], steps: -1, turns: 1.5, calls: 'two' })).toEqual({ spans: [] });
  });

  it('bounds the list at MAX_TRACE_SPANS and counts every entry it did not keep as dropped', () => {
    const spans = [...Array.from({ length: MAX_TRACE_SPANS + 3 }, () => span()), { stage: 'bad stage' }];
    const trace = parseRunOutcomeTrace({ spans, spansDropped: 2 })!;
    expect(trace.spans).toHaveLength(MAX_TRACE_SPANS);
    expect(trace.spansDropped).toBe(2 + 4);
  });

  it('counts a malformed span inside the cap as dropped', () => {
    expect(parseRunOutcomeTrace({ spans: [span(), { stage: 'kernel' }] })).toEqual({ spans: [span()], spansDropped: 1 });
  });
});

describe('parseRunOutcomeEfficiency', () => {
  it('keeps a well-formed report', () => {
    const report = { findings: [finding()], measured: ['efficiency.cardinality-exceeded'], unmeasured: [{ ruleId: 'efficiency.hotspot', reason: 'no-profile' }] };
    expect(parseRunOutcomeEfficiency(report)).toEqual(report);
  });

  it('drops malformed entries and bounds every list', () => {
    const findings = [...Array.from({ length: MAX_EFFICIENCY_ENTRIES + 5 }, () => finding()), finding({ params: { 'bad key': 1 } })];
    const parsed = parseRunOutcomeEfficiency({ findings: [finding({ severity: 'has space' }), ...findings], measured: [], unmeasured: [] })!;
    expect(parsed.findings).toHaveLength(MAX_EFFICIENCY_ENTRIES);
  });

  it('is undefined when a list is missing', () => {
    expect(parseRunOutcomeEfficiency({ findings: [], measured: [] })).toBeUndefined();
  });
});

describe('parseRunOutcomeEvidence', () => {
  it('keeps each half only when it holds', () => {
    expect(parseRunOutcomeEvidence({})).toEqual({});
    expect(parseRunOutcomeEvidence({ trace: { spans: [] }, efficiency: 'x' })).toEqual({ trace: { spans: [] } });
  });

  it('reads any value: a payload that is not an object holds nothing (the cloud passes its evidence object through the same parse)', () => {
    expect(parseRunOutcomeEvidence(null)).toEqual({});
    expect(parseRunOutcomeEvidence([])).toEqual({});
    expect(parseRunOutcomeEvidence('trace')).toEqual({});
  });
});

describe('count / COUNT_MAX (the ONE count bound of the outcome payload)', () => {
  it('keeps a non-negative integer within COUNT_MAX and drops anything else', () => {
    expect(count(0)).toBe(0);
    expect(count(COUNT_MAX)).toBe(COUNT_MAX);
    expect(count(COUNT_MAX + 1)).toBeUndefined();
    expect(count(-1)).toBeUndefined();
    expect(count(1.5)).toBeUndefined();
    expect(count('3')).toBeUndefined();
  });

  it('regression: the run-outcome telemetry parser carries the trace and efficiency through', () => {
    const efficiency = { findings: [], measured: ['efficiency.cardinality-exceeded'], unmeasured: [] };
    const parsed = parseRunOutcomeTelemetry({ trace: { spans: [span()], steps: 1 }, efficiency });
    expect(parsed.trace).toEqual({ spans: [span()], steps: 1 });
    expect(parsed.efficiency).toEqual(efficiency);
  });
});
