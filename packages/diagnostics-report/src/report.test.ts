import { describe, expect, it } from 'vitest';
import { REPORT_BUDGET_CHARS } from './jsonAppendix';
import { diagnosticsReport, diagnosticsSection, sectionLines } from './report';
import type { DiagnosticsContext } from './types';

const ctx: DiagnosticsContext = { capturedAt: '2026-12-09T00:00:00Z', uiVersion: '9.9.9' };

describe('sectionLines', () => {
  it('places a raw section (no title) exactly as written', () => {
    expect(sectionLines({ id: 'a', lines: ['-- A --', 'x: 1', ''] })).toEqual(['-- A --', 'x: 1', '']);
    expect(sectionLines({ id: 'a', title: '', lines: ['raw'] })).toEqual(['raw']);
  });

  it('opens a titled section with a blank line and a markdown heading by default', () => {
    expect(sectionLines({ id: 'a', title: 'Services', lines: ['one'] })).toEqual(['', '## Services', 'one']);
  });

  it('takes the heading style from the caller', () => {
    expect(sectionLines({ id: 'a', title: 'T', lines: ['x'] }, (title) => [`-- ${title} --`])).toEqual(['-- T --', 'x']);
  });
});

describe('diagnosticsSection', () => {
  it('says so when a list is empty rather than dropping the section', () => {
    expect(diagnosticsSection('a', 'T', [], '(none)').lines).toEqual(['(none)']);
    expect(diagnosticsSection('a', 'T', ['x'], '(none)').lines).toEqual(['x']);
  });
});

describe('diagnosticsReport', () => {
  it('lays out banner, environment block, sections in order', () => {
    const text = diagnosticsReport(ctx, [
      { id: 'one', lines: ['-- One --', 'a: 1', ''] },
      { id: 'two', lines: ['-- Two --', 'b: 2'] },
    ], { banner: '=== R ===', environment: [['projectId', 5]] });
    const rows = text.split('\n');
    expect(rows.slice(0, 3)).toEqual(['=== R ===', '', '-- Environment --']);
    expect(rows).toContain('uiVersion: 9.9.9');
    expect(rows).toContain('projectId: 5');
    expect(text.indexOf('-- One --')).toBeLessThan(text.indexOf('-- Two --'));
    expect(text.endsWith('b: 2')).toBe(true);
  });

  it('carries no environment block for a report with no context', () => {
    const text = diagnosticsReport(null, [{ id: 'a', title: 'Only', lines: ['x'] }], { trailingNewline: true });
    expect(text).toBe('\n## Only\nx\n');
  });

  it('redacts every line it renders, appendix included', () => {
    const text = diagnosticsReport(null, [{ id: 'a', lines: ['token=SECRET'] }], {
      redact: (l) => l.replace('SECRET', '***'),
      payload: { data: { k: 'SECRET' }, compact: () => ({}), note: '' },
    });
    expect(text).not.toContain('SECRET');
    expect(text).toContain('token=***');
  });

  it('appends the JSON appendix after the sections', () => {
    const text = diagnosticsReport(ctx, [{ id: 'a', lines: ['x'] }], { payload: { data: { n: 1 }, compact: () => ({}), note: 'cut' } });
    expect(text.indexOf('x')).toBeLessThan(text.indexOf('-- Raw payload (JSON) --'));
    expect(text).toContain('"n": 1');
  });

  // regression: a report whose body leaves no room still ends with its JSON appendix, reduced, with the elision announced
  it('regression: a report that would exceed the budget ends with the compact appendix and says it was elided', () => {
    const big = 'r'.repeat(REPORT_BUDGET_CHARS);
    const text = diagnosticsReport(ctx, [{ id: 'a', lines: [big] }], {
      payload: { data: { rows: [big] }, compact: () => ({ rows: '<elided: 1 row>' }), note: '(rows elided)' },
    });
    const tail = text.slice(text.indexOf('-- Raw payload (JSON) --'));
    expect(tail).toContain('(rows elided)');
    expect(tail).toContain('<elided: 1 row>');
    expect(tail).not.toContain(big);
  });
});
