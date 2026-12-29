import { describe, expect, it } from 'vitest';
import { buildEvermindDiagnostics, evermindDiagnosticsSections } from './diagnosticsReport';

/** The Evermind report is a SECTION PROVIDER: the text is the ONE builder's rendering of its sections. */
describe('evermindDiagnosticsSections', () => {
  const input = { data: null, host: 'web' as const, now: Date.parse('2026-12-09T00:00:00.000Z'), projectName: 'Atlas' };

  it('names a console that never loaded as its own section', () => {
    expect(evermindDiagnosticsSections(input).map((s) => s.id)).toEqual(['header', 'model-state']);
    expect(evermindDiagnosticsSections({ ...input, error: 'boom' }).map((s) => s.id)).toEqual(['header', 'last-error', 'model-state']);
  });

  // regression: the report text is still the sections' lines joined, header first, with nothing added by the one builder
  it('regression: the report text is exactly the sections lines joined, with no banner or environment block added', () => {
    const text = buildEvermindDiagnostics(input);
    expect(text).toBe(evermindDiagnosticsSections(input).flatMap((s) => s.lines).join('\n'));
    expect(text.startsWith('# Project model diagnostics — Atlas\n\n- Generated: 2026-12-09T00:00:00.000Z\n- Surface: web console')).toBe(true);
    expect(text).toContain('The console could not load');
  });
});
