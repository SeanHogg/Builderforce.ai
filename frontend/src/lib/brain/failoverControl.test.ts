import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FAILOVER_SETTINGS } from '@seanhogg/builderforce-brain-embedded';
import { FAILOVER_LABEL_KEYS, buildWebFailover } from './failoverControl';

describe('buildWebFailover', () => {
  it('words every control label from the catalog and carries the value and handler', () => {
    const onChange = vi.fn();
    const failover = buildWebFailover(DEFAULT_FAILOVER_SETTINGS, onChange, (key) => `t:${key}`);
    expect(failover.settings).toBe(DEFAULT_FAILOVER_SETTINGS);
    expect(failover.onChange).toBe(onChange);
    for (const [field, key] of Object.entries(FAILOVER_LABEL_KEYS)) {
      expect((failover.labels as Record<string, string>)[field]).toBe(`t:${key}`);
    }
    expect(Object.keys(failover.labels ?? {}).sort()).toEqual(Object.keys(FAILOVER_LABEL_KEYS).sort());
  });

  it('regression: the picker control is off with an empty list until the person opts in', () => {
    const failover = buildWebFailover(DEFAULT_FAILOVER_SETTINGS, () => undefined, (key) => key);
    expect(failover.settings).toEqual({ autoSelectOnFailover: false, failoverModels: [] });
  });
});
