import { describe, expect, it } from 'vitest';
import {
  EMPTY_ROUTER_INPUTS, routerInputErrors, routerInputsFrom, routerPatch, routerSettingsFrom,
} from './apiKeyRouterSettings';

describe('apiKeyRouterSettings', () => {
  it('turns stored settings into form inputs and back', () => {
    const inputs = routerInputsFrom({ defaultBaseline: 'openai/gpt-5', monthlyBudgetCents: 2500, rpm: 60 });
    expect(inputs).toEqual({ baseline: 'openai/gpt-5', budget: '25.00', rpm: '60' });
    expect(routerSettingsFrom(inputs)).toEqual({ defaultBaseline: 'openai/gpt-5', monthlyBudgetCents: 2500, rpm: 60 });
  });

  it('treats empty fields as no override', () => {
    expect(routerSettingsFrom(EMPTY_ROUTER_INPUTS)).toEqual({ defaultBaseline: null, monthlyBudgetCents: null, rpm: null });
    expect(routerInputsFrom(null)).toEqual(EMPTY_ROUTER_INPUTS);
  });

  it('flags a budget that is not money and an rpm that is not a whole number', () => {
    expect(routerInputErrors({ baseline: '', budget: 'lots', rpm: '1.5' })).toEqual({ budget: true, rpm: true });
    expect(routerInputErrors({ baseline: '', budget: '0', rpm: '0' })).toEqual({ budget: true, rpm: true });
    expect(routerInputErrors({ baseline: '', budget: '12.50', rpm: '30' })).toEqual({ budget: false, rpm: false });
  });

  it('regression: editing one field sends only that field', () => {
    const initial = routerInputsFrom({ defaultBaseline: 'openai/gpt-5', monthlyBudgetCents: 2500, rpm: 60 });
    expect(routerPatch(initial, { ...initial, rpm: '120' })).toEqual({ rpm: 120 });
    expect(routerPatch(initial, { ...initial, budget: '' })).toEqual({ monthlyBudgetCents: null });
    expect(routerPatch(initial, { ...initial, baseline: '' })).toEqual({ defaultBaseline: null });
    expect(routerPatch(initial, initial)).toEqual({});
  });
});
