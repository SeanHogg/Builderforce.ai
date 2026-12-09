import { describe, expect, it } from 'vitest';
import type { RunLogLine } from '@/lib/runTarget/runTarget';
import { appendToLogBuffer, EMPTY_LOG_BUFFER } from './logFilter';

const line = (at: number): RunLogLine => ({ serviceId: 'api', text: `line ${at}`, at });

describe('appendToLogBuffer', () => {
  it('keeps everything under the cap and counts nothing dropped', () => {
    const buffer = appendToLogBuffer(EMPTY_LOG_BUFFER, [line(1), line(2)], 5);
    expect(buffer).toEqual({ lines: [line(1), line(2)], dropped: 0 });
  });

  it('drops the oldest past the cap and counts them across appends', () => {
    const first = appendToLogBuffer(EMPTY_LOG_BUFFER, [line(1), line(2), line(3)], 3);
    const second = appendToLogBuffer(first, [line(4), line(5)], 3);
    expect(second.lines.map((entry) => entry.at)).toEqual([3, 4, 5]);
    expect(second.dropped).toBe(2);
    expect(appendToLogBuffer(second, [line(6)], 3).dropped).toBe(3);
  });
});
