import { describe, expect, it } from 'vitest';
import type { RunLogLine } from '@/lib/runTarget/runTarget';
import { appendLogLines, DEFAULT_LOG_FILTER, filterLogs, logLineKeys, splitMatches } from './logFilter';

const lines: RunLogLine[] = [
  { serviceId: 'db', text: 'PGlite ready on :5432', at: 1 },
  { serviceId: 'api', text: 'listening on :8787', at: 2 },
  { serviceId: 'emails', text: 'exited 1 · restart 1 of 3', at: 3, source: 'runtime' },
  { serviceId: 'emails', text: 'Error: RESEND_API_KEY is not set', at: 4 },
];

describe('filterLogs', () => {
  it('passes everything with the default filter', () => {
    expect(filterLogs(lines, DEFAULT_LOG_FILTER)).toHaveLength(4);
  });

  it('filters by service, by source and by text, each on its own and together', () => {
    expect(filterLogs(lines, { ...DEFAULT_LOG_FILTER, service: 'emails' }).map((l) => l.at)).toEqual([3, 4]);
    expect(filterLogs(lines, { ...DEFAULT_LOG_FILTER, source: 'runtime' }).map((l) => l.at)).toEqual([3]);
    expect(filterLogs(lines, { ...DEFAULT_LOG_FILTER, source: 'output' }).map((l) => l.at)).toEqual([1, 2, 4]);
    expect(filterLogs(lines, { ...DEFAULT_LOG_FILTER, query: 'LISTENING' }).map((l) => l.at)).toEqual([2]);
    expect(filterLogs(lines, { service: 'emails', source: 'output', query: 'error' }).map((l) => l.at)).toEqual([4]);
  });

  it('matches the service id as well as the text', () => {
    expect(filterLogs(lines, { ...DEFAULT_LOG_FILTER, query: 'db' }).map((l) => l.at)).toEqual([1]);
  });
});

describe('appendLogLines', () => {
  it('keeps the newest lines past the cap', () => {
    const next = appendLogLines(lines.slice(0, 3), [lines[3]!], 3);
    expect(next.map((l) => l.at)).toEqual([2, 3, 4]);
  });
});

describe('splitMatches', () => {
  it('flags every case-insensitive match and keeps the text between', () => {
    expect(splitMatches('Error: error here', 'ERROR')).toEqual([
      { text: 'Error', match: true }, { text: ': ', match: false }, { text: 'error', match: true }, { text: ' here', match: false },
    ]);
  });

  it('regression: a line keeps its key when a filter hides its neighbours; identical lines get distinct keys', () => {
    const twin: RunLogLine = { serviceId: 'api', text: 'again', at: 2 };
    const all = [...lines, twin];
    const keys = logLineKeys(all);
    const only = filterLogs(all, { ...DEFAULT_LOG_FILTER, service: 'api' });
    expect(only.map((line) => keys.get(line))).toEqual(['api:2:0', 'api:2:1']);
    expect(new Set(all.map((line) => keys.get(line))).size).toBe(all.length);
  });

  it('returns the text whole when there is no query or no match', () => {
    expect(splitMatches('abc', '')).toEqual([{ text: 'abc', match: false }]);
    expect(splitMatches('abc', 'z')).toEqual([{ text: 'abc', match: false }]);
  });
});
