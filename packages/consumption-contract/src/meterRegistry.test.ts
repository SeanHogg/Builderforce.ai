import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { METER_REGISTRY, knownMeterDefinition, meterDefinition, orderMeters } from './meterRegistry';

const EN = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../frontend/src/i18n/messages/en.json', import.meta.url)), 'utf8'),
) as Record<string, unknown>;

function lookup(path: string): unknown {
  return path.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], EN);
}

describe('METER_REGISTRY', () => {
  it('has unique keys', () => {
    const keys = METER_REGISTRY.map((meter) => meter.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('gives every meter a label key present in en.json', () => {
    for (const meter of METER_REGISTRY) {
      expect(typeof lookup(meter.labelKey), meter.key).toBe('string');
    }
  });

  it('uses only known unit kinds and periods', () => {
    for (const meter of METER_REGISTRY) {
      expect(['count', 'bytes', 'minutes', 'credits']).toContain(meter.unitKind);
      expect(['daily', 'monthly']).toContain(meter.period);
    }
  });

  it('looks a definition up by key and misses on an unknown key', () => {
    expect(meterDefinition('ingestion')?.unitKind).toBe('bytes');
    expect(meterDefinition('unknown_future_meter')).toBeUndefined();
    expect(knownMeterDefinition('ai_credits').unit).toBe('credits');
  });

  it('regression: the allowance meters are credits and container minutes, not tokens and sandbox runs', () => {
    expect(knownMeterDefinition('ai_credits')).toMatchObject({ unit: 'credits', unitKind: 'credits', period: 'monthly' });
    expect(knownMeterDefinition('container_minutes')).toMatchObject({ unit: 'minutes', unitKind: 'minutes', period: 'monthly' });
    expect(meterDefinition('ai_tokens')).toBeUndefined();
    expect(meterDefinition('stage_sandbox_runs')).toBeUndefined();
  });
});

describe('orderMeters', () => {
  it('sorts by registry order with unknown keys last in arrival order', () => {
    const ordered = orderMeters([
      { key: 'zzz_future' },
      { key: 'ingestion' },
      { key: 'ai_credits' },
      { key: 'aaa_future' },
    ]).map((meter) => meter.key);
    expect(ordered).toEqual(['ai_credits', 'ingestion', 'zzz_future', 'aaa_future']);
  });
});
