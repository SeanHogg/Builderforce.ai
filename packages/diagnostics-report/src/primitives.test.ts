import { describe, expect, it } from 'vitest';
import { capText, collapseRuns, environmentLines, line, MAX_DETAIL_CHARS, windowRows } from './primitives';

describe('line', () => {
  it('writes absent values explicitly and booleans as yes/no', () => {
    expect(line('a', null)).toBe('a: (none)');
    expect(line('a', undefined)).toBe('a: (none)');
    expect(line('a', '')).toBe('a: (none)');
    expect(line('a', true)).toBe('a: yes');
    expect(line('a', false)).toBe('a: no');
    expect(line('a', 0)).toBe('a: 0');
  });
});

describe('capText', () => {
  it('announces the overflow instead of truncating silently', () => {
    expect(capText('x'.repeat(MAX_DETAIL_CHARS + 5))).toBe(`${'x'.repeat(MAX_DETAIL_CHARS)}… (+5 chars)`);
    expect(capText('short')).toBe('short');
  });

  it('degrades a wrong-shaped body to its own text rather than throwing', () => {
    expect(capText(undefined as unknown as string)).toBe('');
    expect(capText(42 as unknown as string)).toBe('42');
  });
});

describe('environmentLines', () => {
  it('opens with the heading, stamps the capture and appends the report-specific identity pairs', () => {
    const lines = environmentLines({ capturedAt: '2026-12-09T00:00:00Z', uiVersion: '1.2.3' }, [['projectId', 7]]);
    expect(lines[0]).toBe('-- Environment --');
    expect(lines).toContain('capturedAt: 2026-12-09T00:00:00Z');
    expect(lines).toContain('uiVersion: 1.2.3');
    expect(lines).toContain('apiVersion: (none)');
    expect(lines[lines.length - 1]).toBe('projectId: 7');
  });
});

describe('collapseRuns', () => {
  it('merges only CONSECUTIVE identical rows and keeps the last stamp', () => {
    const rows = [
      { k: 'a', at: '1' }, { k: 'a', at: '2' }, { k: 'b', at: '3' }, { k: 'a', at: '4' },
    ];
    const runs = collapseRuns(rows, (r) => r.k, (r) => r.at);
    expect(runs.map((r) => [r.item.k, r.repeats, r.lastStamp])).toEqual([['a', 2, '2'], ['b', 1, '3'], ['a', 1, '4']]);
  });
});

describe('windowRows', () => {
  const rows = ['1', '2', '3', '4', '5', '6'];
  it('returns the rows untouched when they fit', () => {
    expect(windowRows(rows, { head: 3, tail: 3, note: () => ['x'] })).toEqual(rows);
  });

  it('keeps head and tail and REPORTS the elision', () => {
    expect(windowRows(rows, { head: 2, tail: 1, note: (n) => [`… ${n} elided …`] })).toEqual(['1', '2', '… 3 elided …', '6']);
  });
});
