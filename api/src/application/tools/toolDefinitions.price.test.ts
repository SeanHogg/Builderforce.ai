import { describe, expect, it } from 'vitest';
import { PLANNING_REFERENCE_MODELS, blendedPerMillion, planningPerMillion } from '@builderforce/model-catalog';
import { aiCostEstimatorPricePerMTok } from '@builderforce/agent-tools/diagnostics';

describe('ai-cost-estimator prices', () => {
  it('regression: each model tier is priced from the catalog, not a local table', () => {
    expect(aiCostEstimatorPricePerMTok(0)).toBe(planningPerMillion('frontier'));
    expect(aiCostEstimatorPricePerMTok(1)).toBe(planningPerMillion('mid'));
    expect(aiCostEstimatorPricePerMTok(2)).toBe(planningPerMillion('budget'));
    expect(aiCostEstimatorPricePerMTok(0)).toBe(blendedPerMillion(PLANNING_REFERENCE_MODELS.frontier));
  });

  it('clamps an out-of-range slider value to the nearest class', () => {
    expect(aiCostEstimatorPricePerMTok(-4)).toBe(planningPerMillion('frontier'));
    expect(aiCostEstimatorPricePerMTok(9)).toBe(planningPerMillion('budget'));
  });
});
