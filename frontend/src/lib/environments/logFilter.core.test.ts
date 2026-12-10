import { describe, expect, it } from 'vitest';
import type { RunLogLine } from '@/lib/runTarget/runTarget';
import { DEFAULT_LOG_FILTER, filterLogs } from './logFilter';

const lines: RunLogLine[] = [
  { serviceId: 'api', text: 'listening', at: 1 },
  { serviceId: 'api', text: 'restart 1', at: 2, source: 'runtime' },
  { serviceId: 'db', text: 'ready', at: 3 },
];

describe('filterLogs (runtime rules)', () => {
  it('regression: returns the very line objects, so keys held per line survive a filter', () => {
    const shown = filterLogs(lines, { ...DEFAULT_LOG_FILTER, service: 'api' });
    expect(shown[0]).toBe(lines[0]);
    expect(shown[1]).toBe(lines[1]);
  });

  it('regression: an output line is the runtime source filter\'s opposite, and a service id still matches the search', () => {
    expect(filterLogs(lines, { ...DEFAULT_LOG_FILTER, source: 'output' }).map((l) => l.at)).toEqual([1, 3]);
    expect(filterLogs(lines, { ...DEFAULT_LOG_FILTER, query: 'DB' }).map((l) => l.at)).toEqual([3]);
    expect(filterLogs(lines, { service: 'api', source: 'runtime', query: 'restart' }).map((l) => l.at)).toEqual([2]);
  });
});
