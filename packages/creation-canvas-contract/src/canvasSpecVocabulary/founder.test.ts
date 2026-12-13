import { describe, expect, it } from 'vitest';
import { FOUNDER_OBJECT_KINDS } from '../objectKinds.js';
import { FOUNDER_SPEC_FLAGS } from './founder.js';

const flagsOf = (kind: keyof typeof FOUNDER_SPEC_FLAGS, name: string) => FOUNDER_SPEC_FLAGS[kind][name];
const namesWhere = (keep: (flags: { readonly bookkeeping?: true }) => boolean) =>
  Object.values(FOUNDER_SPEC_FLAGS).flatMap((kind) => Object.entries(kind).filter(([, flags]) => keep(flags)).map(([name]) => name));

describe('the founder spec flag table', () => {
  it('regression: declares exactly the founder object kinds, each with fields', () => {
    expect(Object.keys(FOUNDER_SPEC_FLAGS).sort()).toEqual([...FOUNDER_OBJECT_KINDS].sort());
    for (const kind of FOUNDER_OBJECT_KINDS) expect(Object.keys(FOUNDER_SPEC_FLAGS[kind]).length).toBeGreaterThan(0);
  });

  it('regression: lists a known kind\'s fields in declaration order', () => {
    expect(Object.keys(FOUNDER_SPEC_FLAGS.exitScenario)).toEqual(['companyRef', 'exitValue', 'debt', 'vesting', 'summary']);
    expect(Object.keys(FOUNDER_SPEC_FLAGS.objective)).toEqual(['owner', 'period', 'progress', 'keyResults', 'rationale', 'sources']);
    expect(Object.keys(FOUNDER_SPEC_FLAGS.invoice).slice(0, 3)).toEqual(['customer', 'customerAccount', 'invoiceNumber']);
  });

  it('regression: carries the flags the frontend spec used to declare inline', () => {
    expect(flagsOf('equityGrant', 'cliffAt')).toEqual({ derived: true, deadline: true });
    expect(flagsOf('equityGrant', 'daysToCliff')).toEqual({ computed: true });
    expect(flagsOf('contract', 'nextObligationAt')).toEqual({ deadline: true, computed: true });
    expect(flagsOf('contract', 'renewsAt')).toEqual({ deadline: true });
    expect(flagsOf('invoice', 'dueAt')).toEqual({ deadline: true });
    expect(flagsOf('invoice', 'customerAccount')).toEqual({ derived: true, computed: true });
    expect(flagsOf('bill', 'contractObligation')).toEqual({ derived: true, computed: true });
    expect(flagsOf('marketSize', 'tam')).toEqual({ derived: true, computed: true });
    expect(flagsOf('capTable', 'holders')).toEqual({ derived: true });
    expect(flagsOf('dataRoom', 'expiresAt')).toEqual({ derived: true, deadline: true });
    expect(flagsOf('fundingRound', 'closeTarget')).toEqual({ deadline: true });
    expect(flagsOf('payRun', 'paidAt')).toEqual({});
  });

  it('regression: the bookkeeping names the empty-shell rule reads come from the table', () => {
    const bookkeeping = new Set(namesWhere((flags) => flags.bookkeeping === true));
    for (const name of ['state', 'series', 'fetchedAt', 'lastEvaluatedAt', 'capturedAt', 'abTestKey', 'syncedAt', 'signatureState', 'approvedBy', 'dataRoomId']) {
      expect(bookkeeping.has(name)).toBe(true);
    }
    expect(bookkeeping.has('summary')).toBe(false);
  });

  it('shares the common summary and sources entries rather than restating them', () => {
    expect(flagsOf('company', 'sources')).toEqual({ bookkeeping: true });
    expect(flagsOf('company', 'summary')).toEqual({});
    expect(flagsOf('budget', 'currency')).toEqual(flagsOf('forecast', 'currency'));
  });
});
