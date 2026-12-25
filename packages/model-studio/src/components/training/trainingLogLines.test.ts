import { describe, expect, it } from 'vitest';
import { MAX_LOG_LINES, withLogLine } from './trainingLogLines';

const logOf = (n: number): string[] => {
  let lines: string[] = [];
  for (let i = 1; i <= n; i += 1) lines = withLogLine(lines, `line ${i}`);
  return lines;
};

describe('withLogLine', () => {
  it('adds the line last and leaves the list it was given alone', () => {
    const before = ['a'];
    expect(withLogLine(before, 'b')).toEqual(['a', 'b']);
    expect(before).toEqual(['a']);
  });

  it('regression: the log a line is added to stops growing — 100, 1 000 and 10 000 lines written', () => {
    expect([100, 1_000, 10_000].map((n) => logOf(n).length)).toEqual([100, MAX_LOG_LINES, MAX_LOG_LINES]);
  });

  it('drops the oldest line, never the newest', () => {
    const lines = logOf(MAX_LOG_LINES + 2);
    expect(lines[0]).toBe('line 3');
    expect(lines[lines.length - 1]).toBe(`line ${MAX_LOG_LINES + 2}`);
  });
});
