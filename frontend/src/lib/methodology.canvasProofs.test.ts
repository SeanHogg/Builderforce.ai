import { describe, expect, it } from 'vitest';
import { CANVAS_EXPERIMENT_PROOFS, PROOF_FORMS } from './methodology';

describe('canvas experiment proofs', () => {
  it('regression: A/B and concierge are declared canvas experiments, listed as proof forms and never live', () => {
    expect([...CANVAS_EXPERIMENT_PROOFS].sort()).toEqual(['ab-test', 'concierge']);
    for (const key of CANVAS_EXPERIMENT_PROOFS) {
      const form = PROOF_FORMS.find((entry) => entry.key === key);
      expect(form, key).toBeDefined();
      expect(form!.live).toBe(false);
    }
  });
});
