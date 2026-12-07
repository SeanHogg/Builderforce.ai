import { describe, expect, it } from 'vitest';
import { METER_REGISTRY } from '@builderforce/consumption-contract';
import { METER_SOURCES, meterSourcesOf } from './meterSources';
import { resolveMeterLimits } from './meters';
import { TenantPlan } from '../../domain/shared/types';

describe('meter sources', () => {
  it('regression: every registry meter has exactly one source entry, and nothing else does', () => {
    expect(Object.keys(METER_SOURCES).sort()).toEqual(METER_REGISTRY.map((d) => d.key).sort());
  });

  it('every flow meter names a real allowance field', () => {
    const limits = resolveMeterLimits({ effectivePlan: TenantPlan.FREE, tenantUsageOverride: null, isSuperadmin: false });
    for (const [key, source] of meterSourcesOf('flow')) {
      expect(typeof limits[source.limit], key).toBe('number');
    }
  });

  it('splits into flow and snapshot meters without losing one', () => {
    const flow = meterSourcesOf('flow').map(([key]) => key);
    const snapshot = meterSourcesOf('snapshot').map(([key]) => key);
    expect(snapshot.sort()).toEqual(['data_storage', 'replay_recordings']);
    expect(flow.length + snapshot.length).toBe(METER_REGISTRY.length);
  });
});
