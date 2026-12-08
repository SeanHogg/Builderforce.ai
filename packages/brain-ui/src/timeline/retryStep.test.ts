import { describe, expect, it } from 'vitest';
import { DEFAULT_RETRY_LABELS, retryLine, retryOf } from './retryStep';

describe('retryOf', () => {
  it('reads a truncated and a malformed retry', () => {
    expect(retryOf({ reason: 'truncated', attempt: 1, max: 3, model: 'x' })).toEqual({ reason: 'truncated', attempt: 1, max: 3 });
    expect(retryOf({ reason: 'malformed', attempt: 2, max: 2 })).toEqual({ reason: 'malformed', attempt: 2, max: 2 });
  });

  it('refuses unreadable results', () => {
    expect(retryOf(null)).toBeNull();
    expect(retryOf('x')).toBeNull();
    expect(retryOf({ reason: 'other', attempt: 1, max: 2 })).toBeNull();
    expect(retryOf({ reason: 'truncated', max: 2 })).toBeNull();
  });

  it('never reports a ceiling below the attempt', () => {
    expect(retryOf({ reason: 'truncated', attempt: 3 })).toEqual({ reason: 'truncated', attempt: 3, max: 3 });
  });
});

describe('retryLine', () => {
  it('fills the catalog text per reason', () => {
    expect(retryLine({ reason: 'truncated', attempt: 1, max: 3 }, DEFAULT_RETRY_LABELS))
      .toBe('Response hit the output limit — retrying in smaller steps (1 of 3)');
    expect(retryLine({ reason: 'malformed', attempt: 2, max: 3 }, DEFAULT_RETRY_LABELS))
      .toBe('Unreadable tool call — asking again (2 of 3)');
  });

  it('uses a host-supplied translation', () => {
    expect(retryLine({ reason: 'malformed', attempt: 1, max: 2 }, { ...DEFAULT_RETRY_LABELS, retryMalformed: 'Nochmal ({attempt}/{max})' })).toBe('Nochmal (1/2)');
  });
});
