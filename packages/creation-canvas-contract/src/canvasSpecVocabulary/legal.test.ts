import { describe, expect, it } from 'vitest';
import { LEGAL_SPEC_FLAGS } from './legal.js';

describe('legal spec flags', () => {
  it('regression: every legalDocument field except the authored summary is bookkeeping', () => {
    const { summary, ...projected } = LEGAL_SPEC_FLAGS.legalDocument;
    expect(summary).toEqual({});
    expect(Object.keys(projected)).toContain('documentStatus');
    expect(Object.values(projected).every((flags) => flags.bookkeeping === true)).toBe(true);
  });

  it('regression: the renewal and next-action dates are watched deadlines that stay bookkeeping', () => {
    expect(LEGAL_SPEC_FLAGS.legalEntity.renewsAt).toEqual({ bookkeeping: true, deadline: true });
    expect(LEGAL_SPEC_FLAGS.ipAsset.renewsAt).toEqual({ bookkeeping: true, deadline: true });
    expect(LEGAL_SPEC_FLAGS.legalMatter.nextActionAt).toEqual({ bookkeeping: true, deadline: true });
  });

  it('regression: computed fields carry the computed flag and the counterparty account is derived and computed', () => {
    expect(LEGAL_SPEC_FLAGS.ipAsset.assignment).toEqual({ computed: true });
    expect(LEGAL_SPEC_FLAGS.legalMatter.spendAgainstExposure).toEqual({ computed: true });
    expect(LEGAL_SPEC_FLAGS.legalMatter.counterpartyAccount).toEqual({ derived: true, computed: true });
  });
});
