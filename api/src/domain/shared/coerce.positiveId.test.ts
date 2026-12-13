import { describe, expect, it } from 'vitest';
import { positiveId, rowId } from './coerce';

class CallerError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

describe('positiveId', () => {
  it('floors a positive id', () => {
    expect(positiveId('7', () => new Error('bad'))).toBe(7);
    expect(positiveId('7.9', () => new Error('bad'))).toBe(7);
  });

  it('throws the caller-built error for zero, negatives and non-numbers', () => {
    for (const raw of ['0', '-3', 'x', '', 'Infinity']) {
      expect(() => positiveId(raw, () => new CallerError('That is not a page id.', 400))).toThrow(CallerError);
    }
  });

  it('builds the error lazily, only on refusal', () => {
    let built = 0;
    positiveId('5', () => { built += 1; return new Error('bad'); });
    expect(built).toBe(0);
  });

  it('regression: each migrated caller keeps its own error class and message', () => {
    expect(() => positiveId('0', () => new CallerError('That is not a data-room id.', 400)))
      .toThrow('That is not a data-room id.');
    expect(() => rowId('0')).toThrow('That is not an id.');
  });
});
