import { describe, expect, it } from 'vitest';
import { initialsOf } from './avatar';

describe('initialsOf', () => {
  it('regression: a longer name takes its first and last word on every surface', () => {
    expect(initialsOf('Ada Maria Lopez')).toBe('AL');
    expect(initialsOf('Bob Developer')).toBe('BD');
  });

  it('takes two letters of a single word, and no bracket', () => {
    expect(initialsOf('Alice')).toBe('AL');
    expect(initialsOf('Bob (Developer)')).toBe('BD');
  });

  it('answers the placeholder for no name', () => {
    expect(initialsOf('  ')).toBe('?');
    expect(initialsOf(null)).toBe('?');
    expect(initialsOf(undefined, 'U')).toBe('U');
  });
});
