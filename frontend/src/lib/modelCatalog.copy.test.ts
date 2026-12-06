import { describe, expect, it } from 'vitest';
import { BUILDERFORCE_MODELS } from './modelCatalog';

describe('Builderforce model catalog copy (B8)', () => {
  it('regression: the descriptions state no token allowance number (limits come from the plan contract, not the copy)', () => {
    for (const record of BUILDERFORCE_MODELS) {
      expect(record.description, record.id).not.toMatch(/[0-9]+[KM]? tokens?\/day/);
    }
  });

  it('regression: no description carries a hard-coded "Upgrade to <plan>" pitch', () => {
    for (const record of BUILDERFORCE_MODELS) {
      expect(record.description, record.id).not.toMatch(/Upgrade to (Pro|Teams)/);
    }
  });
});
