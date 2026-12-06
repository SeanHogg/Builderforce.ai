import { describe, expect, it } from 'vitest';
import { isPremiumModelSelection } from '@builderforce/model-catalog';
import { PREMIUM_CASES } from '@builderforce/model-catalog/premium-cases';
import { BUILDERFORCE_MODELS, premiumFactsOf, type ModelRecord } from './modelCatalog';

const paid = { prompt: 0.000002, completion: 0.000008 };
const record = (id: string, extra: Partial<ModelRecord> = {}): ModelRecord => ({
  id, name: id, provider: 'v', description: '', contextLength: 1, pricing: paid, ...extra,
});
const verdict = (rec: ModelRecord, viewerPool: string[]) => isPremiumModelSelection(premiumFactsOf(rec, new Set(viewerPool)));

/** The same fixture rows (`premium.cases.ts`) the gateway's `premiumParity.test.ts` iterates. */
describe('regression: client and server agree on isPremiumModelSelection', () => {
  it.each(PREMIUM_CASES)('$label: $id -> $premium', ({ id, routedByOpenRouter, inPlanPool, premium }) => {
    // A non-OpenRouter row is the browser's own-product shape (`isBuilderforce`): the catalog holds only OpenRouter ids.
    const rec = record(id, routedByOpenRouter ? {} : { isBuilderforce: true });
    expect(verdict(rec, inPlanPool ? [id] : [])).toBe(premium);
  });

  it('regression: a pro-pool model is premium to a FREE viewer (the gateway gates it), not premium to a paid one', () => {
    const proModel = record('anthropic/claude-sonnet-5', { pool: 'pro' });
    expect(verdict(proModel, ['meta/llama-3:free'])).toBe(true); // free viewer's pool lacks it
    expect(verdict(proModel, ['meta/llama-3:free', 'anthropic/claude-sonnet-5'])).toBe(false); // paid viewer's pool has it
  });

  it('never classes our own Free / Pro product cards as premium', () => {
    for (const product of BUILDERFORCE_MODELS) expect(verdict(product, [])).toBe(false);
  });
});
