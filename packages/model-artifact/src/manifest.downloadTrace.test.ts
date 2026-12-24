import { describe, expect, it } from 'vitest';
import { downloadTraceOf } from './manifest.js';

const OWN = '0123456789abcdef0123456789abcdef';
const FALLBACK = 'fedcba9876543210fedcba9876543210';

describe('downloadTraceOf', () => {
  it("the manifest's valid trace wins over the fallback", () => {
    expect(downloadTraceOf({ traceId: OWN }, FALLBACK)).toBe(OWN);
  });

  it('regression: a null view trace with a manifest trace takes the manifest trace', () => {
    expect(downloadTraceOf({ traceId: OWN }, null)).toBe(OWN);
  });

  it('the fallback when the manifest has no trace, or a malformed one', () => {
    expect(downloadTraceOf({}, FALLBACK)).toBe(FALLBACK);
    expect(downloadTraceOf({ traceId: 'not-a-trace' }, FALLBACK)).toBe(FALLBACK);
    expect(downloadTraceOf(undefined, FALLBACK)).toBe(FALLBACK);
  });

  it('undefined when neither carries a valid trace (the caller mints one)', () => {
    expect(downloadTraceOf(undefined, undefined)).toBeUndefined();
    expect(downloadTraceOf({ traceId: 'x' }, null)).toBeUndefined();
    expect(downloadTraceOf(null, 'ABCDEF0123456789ABCDEF0123456789')).toBeUndefined();
  });
});
