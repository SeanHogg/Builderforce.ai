import { describe, expect, it } from 'vitest';
import { cappedSpanAttributes, SPAN_ATTRIBUTES_MAX_KEYS, telemetrySpanRow } from './telemetrySpanRow';

const NOW = new Date('2026-12-23T00:00:00Z');

describe('telemetrySpanRow', () => {
  it('maps a span to the row the HTTP ingest wrote before attributes existed', () => {
    const row = telemetrySpanRow(7, 3, { kind: 'llm.call', durationMs: 12, estimatedCostUsd: 0.5, error: null }, NOW, 'hdr');
    expect(row).toMatchObject({
      tenantId: 7, agentHostId: 3, traceId: 'hdr', kind: 'llm.call', durationMs: 12, error: null, attributes: null, ts: NOW, createdAt: NOW,
    });
    expect(row.estimatedCostUsd).toBeGreaterThan(0);
  });

  it('prefers the span trace id, then the fallback, then unknown', () => {
    expect(telemetrySpanRow(7, null, { kind: 'k', traceId: 'a' }, NOW, 'b').traceId).toBe('a');
    expect(telemetrySpanRow(7, null, { kind: 'k' }, NOW).traceId).toBe('unknown');
  });

  it('regression: rounds a fractional duration for the integer column', () => {
    expect(telemetrySpanRow(7, null, { kind: 'k', durationMs: 4.6 }, NOW).durationMs).toBe(5);
  });
});

describe('cappedSpanAttributes', () => {
  it('keeps at most the cap, and stores no empty object', () => {
    const many = Object.fromEntries(Array.from({ length: SPAN_ATTRIBUTES_MAX_KEYS + 5 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(cappedSpanAttributes(many) ?? {})).toHaveLength(SPAN_ATTRIBUTES_MAX_KEYS);
    expect(cappedSpanAttributes({})).toBeNull();
    expect(cappedSpanAttributes(undefined)).toBeNull();
  });
});
