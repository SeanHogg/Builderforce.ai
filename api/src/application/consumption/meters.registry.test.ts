import { describe, expect, it } from 'vitest';
import { METER_REGISTRY } from '@builderforce/consumption-contract';
import { makeMeter } from './meters';

/**
 * The meter keys and units on `GET /api/consumption` are the shared registry's, not a
 * union declared beside the accountants (it used to be declared three times).
 */
describe('consumption meters read the registry', () => {
  it('regression: every registry meter is emitted with the registry key and unit', () => {
    for (const definition of METER_REGISTRY) {
      const snapshot = makeMeter(definition.key, 10, 100);
      expect(snapshot.key).toBe(definition.key);
      expect(snapshot.unit).toBe(definition.unit);
    }
  });

  it('computes the allowance fields from used and limit', () => {
    expect(makeMeter('ai_credits', 25, 100)).toMatchObject({ unlimited: false, remaining: 75, percentUsed: 25 });
    expect(makeMeter('ingestion', 5, -1)).toMatchObject({ unlimited: true, remaining: -1, percentUsed: 0 });
  });
});
