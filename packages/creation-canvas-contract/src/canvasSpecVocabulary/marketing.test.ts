import { describe, expect, it } from 'vitest';
import { MARKETING_SPEC_FLAGS } from './marketing.js';

describe('marketing spec flags', () => {
  it('regression: the audience counts are written by the refresh and sendableCount is computed', () => {
    const audience = MARKETING_SPEC_FLAGS.audience;
    expect(audience.size).toEqual({ derived: true });
    expect(audience.suppressedCount).toEqual({ derived: true });
    expect(audience.refreshedAt).toEqual({ derived: true });
    expect(audience.sendableCount).toEqual({ computed: true });
    expect(audience.consentBasis).toEqual({});
  });

  it('regression: the brand kit id is bookkeeping and the bound count is computed', () => {
    expect(MARKETING_SPEC_FLAGS.brandKit.brandKitId).toEqual({ bookkeeping: true });
    expect(MARKETING_SPEC_FLAGS.brandKit.boundObjects).toEqual({ computed: true });
    expect(MARKETING_SPEC_FLAGS.brandKit.sources).toEqual({ bookkeeping: true });
  });
});
