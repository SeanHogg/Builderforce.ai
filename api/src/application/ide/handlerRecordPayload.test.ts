import { describe, expect, it } from 'vitest';
import { handlerRecordPayload } from './handlerRecordPayload';

describe('handlerRecordPayload', () => {
  it('regression: strips every casing of email when asked', () => {
    expect(handlerRecordPayload({ a: 1, email: 'x', Email: 'y', eMaIl: 'z' }, true)).toEqual({ a: 1 });
  });

  it('regression: strips every key that names an email, recursively (round 5, L2)', () => {
    expect(handlerRecordPayload({
      a: 1, contactEmail: 'x', user_email: 'y', 'e-mail': 'z', E_Mail: 'w', emailOptIn: true,
      nested: { workEmail: 'v', keep: 2, deeper: { 'Billing-E-mail': 'u' } },
      list: [{ email: 't', k: 3 }, 'plain'],
    }, true)).toEqual({ a: 1, nested: { keep: 2, deeper: {} }, list: [{ k: 3 }, 'plain'] });
  });

  it('keeps everything when not stripping, and reads a non-object payload as {}', () => {
    expect(handlerRecordPayload({ a: 1, Email: 'y' }, false)).toEqual({ a: 1, Email: 'y' });
    expect(handlerRecordPayload(null, true)).toEqual({});
    expect(handlerRecordPayload([1, 2], false)).toEqual({});
  });

  it('keeps keys that do not name an email', () => {
    expect(handlerRecordPayload({ title: 'Milk', mail: 'box', emerald: 1 }, true)).toEqual({ title: 'Milk', mail: 'box', emerald: 1 });
  });
});
