import { describe, expect, it } from 'vitest';
import { assembleCharges } from './apiCharges';

const usage = (id: number, over: Partial<Parameters<typeof assembleCharges>[0][number]> = {}) => ({
  id, createdAt: '2026-12-01T10:00:00.000Z', model: 'openai/gpt-x', promptTokens: 100, completionTokens: 20,
  costUsdMillicents: 2_500, costSource: 'billed', ...over,
});

describe('assembleCharges', () => {
  it('attaches each row its own debit lines in line order, as positive cents on the api_usd wallet', () => {
    const [first, second] = assembleCharges([usage(10), usage(11)], [
      { reference: 'api-usage:10:1', amount: '-1', reason: 'request_fee' },
      { reference: 'api-usage:10:0', amount: '-3', reason: 'tokens' },
      { reference: 'api-usage:99:0', amount: '-7', reason: 'tokens' },
    ]);
    expect(first!.lines).toEqual([
      { wallet: 'api_usd', reason: 'tokens', amountCents: 3 },
      { wallet: 'api_usd', reason: 'request_fee', amountCents: 1 },
    ]);
    expect(second!.lines).toEqual([]);
  });

  it('states the billed cost in cents only when the vendor billed it; an estimate is null', () => {
    const [billed, estimated] = assembleCharges([usage(1), usage(2, { costSource: 'estimated' })], []);
    expect(billed).toMatchObject({ id: '1', billedCostCents: 2.5, promptTokens: 100, completionTokens: 20 });
    expect(estimated!.billedCostCents).toBeNull();
  });
});
