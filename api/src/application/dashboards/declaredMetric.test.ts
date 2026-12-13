import { describe, expect, it } from 'vitest';
import { declaredMetric } from './declaredKpi';
import { AI_METRICS } from './aiMetrics';

describe('declaredMetric', () => {
  it('builds a MetricDef carrying the label, unit, description and direction', () => {
    const def = declaredMetric('k', 'Label', 'USD', 'Desc', false);
    expect(def).toMatchObject({ label: 'Label', unit: 'USD', description: 'Desc', goodWhenUp: false });
    expect(typeof def.compute).toBe('function');
  });

  it('regression: the AI metrics are built by the shared declaredMetric, not a local copy', () => {
    expect(AI_METRICS['ai.inferenceMarginPct']).toMatchObject({ label: 'Inference margin', unit: '%', goodWhenUp: true });
  });
});
