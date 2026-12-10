import { describe, expect, it } from 'vitest';
import { REPORT_BUDGET_CHARS, sectionLines } from '@builderforce/diagnostics-report';
import { buildLifecycleDiagnosticsReport, lifecycleDiagnosticsSections } from './lifecycleDiagnostics';
import { buildManagerChatDiagnosticsReport, managerChatDiagnosticsSections } from './managerChatDiagnostics';
import { buildQualityDiagnosticsReport, qualityDiagnosticsSections } from './qualityDiagnostics';
import type { LifecycleEvent, TicketLifecycle } from './builderforceApi';

/**
 * Every report builder is a SECTION PROVIDER: it returns sections as data and the ONE
 * `diagnosticsReport` renders them. These hold the two halves together — the provider's
 * sections are exactly what the report body is made of, in order, between the environment
 * block and the JSON appendix.
 */
const ctx = { capturedAt: '2026-12-09T00:00:00.000Z', uiVersion: '2026.12.1', apiVersion: '2026.12.2' };
const flat = (sections: ReadonlyArray<{ id: string; title?: string; lines: string[] }>): string => sections.flatMap((s) => sectionLines(s)).join('\n');

const verdict = {
  origin: 'unknown', currentStatus: 'in_review', isTerminal: false,
  autonomousHops: 0, humanHops: 0, backwardHops: 0,
  runsDispatched: 0, runsCompleted: 0, runsFailed: 0, hasLiveRun: false,
  reachedTerminal: false, fullyAutonomous: false, progressedAutonomously: false,
  stalled: false, stallReason: null, stallText: null,
};
const lifecycle = (events: LifecycleEvent[]): TicketLifecycle => ({
  taskId: 1, projectId: 2, key: 'K-1', title: 'T', createdAt: '2026-12-01T00:00:00.000Z',
  events, verdict, failures: [], dispatchers: [], gate: null,
} as unknown as TicketLifecycle);

describe('lifecycle report provider', () => {
  it('names its sections in the documented order', () => {
    expect(lifecycleDiagnosticsSections(lifecycle([])).map((s) => s.id))
      .toEqual(['ticket', 'verdict', 'gate', 'failures', 'dispatchers', 'counters', 'custody']);
  });

  // regression: the lifecycle report is still banner, environment block, then the sections verbatim
  it('regression: the report is the banner, the environment block, then the provider sections verbatim', () => {
    const data = lifecycle([]);
    const text = buildLifecycleDiagnosticsReport(data, ctx);
    const rows = text.split('\n');
    expect(rows.slice(0, 3)).toEqual(['=== BUILDERFORCE TICKET LIFECYCLE DIAGNOSTICS ===', '', '-- Environment --']);
    expect(text).toContain(`\n\n${flat(lifecycleDiagnosticsSections(data))}\n-- Raw payload (JSON) --`);
  });

  // regression: the report still ends with its JSON appendix inside the budget when the events are huge
  it('regression: a huge event list still ends with the JSON appendix, elided, inside the budget', () => {
    const events = Array.from({ length: 800 }, (_, i) => ({
      at: `2026-12-01T00:${String(i % 60).padStart(2, '0')}:00.000Z`, kind: 'lane_moved', actorKind: 'system', actorName: null,
      fromStatus: `s${i}`, toStatus: `s${i + 1}`, isBackward: false, source: 'task_status_transitions',
      detail: `${'d'.repeat(120)} ${i}`,
    })) as unknown as LifecycleEvent[];
    const text = buildLifecycleDiagnosticsReport(lifecycle(events), ctx);
    expect(text.length).toBeLessThan(REPORT_BUDGET_CHARS);
    expect(text).toContain('(events elided: the full report would exceed');
    expect(text).toContain('<elided: 800 events');
    expect(text.lastIndexOf('-- Raw payload (JSON) --')).toBeGreaterThan(text.indexOf('-- Chain of custody'));
  });
});

describe('manager chat report provider', () => {
  const input = { projectId: 4, handle: null, messages: [], trace: null };

  it('names its sections in the documented order', () => {
    expect(managerChatDiagnosticsSections(input).map((s) => s.id)).toEqual(['findings', 'who-answers', 'transcript', 'trace']);
  });

  // regression: the chat report still carries the project and chat identity in its environment block and ends with the JSON appendix
  it('regression: the report keeps its identity pairs in the environment block and ends with the JSON appendix', () => {
    const text = buildManagerChatDiagnosticsReport(input, ctx);
    expect(text.startsWith('=== BUILDERFORCE — ASK THE MANAGER (CHAT DIAGNOSTICS) ===\n\n-- Environment --')).toBe(true);
    expect(text).toContain('projectId: 4');
    expect(text).toContain('chatId: (unresolved)');
    expect(text).toContain(`${flat(managerChatDiagnosticsSections(input))}\n-- Raw payload (JSON) --`);
    expect(JSON.parse(text.slice(text.indexOf('{', text.indexOf('-- Raw payload (JSON) --'))))).toMatchObject({ projectId: 4 });
  });
});

describe('quality report provider', () => {
  const input = { projectId: null, status: null, level: null, groups: [], stats: null, statsError: 'offline' };

  it('names its sections in the documented order', () => {
    expect(qualityDiagnosticsSections(input).map((s) => s.id)).toEqual(['scope', 'overview', 'errors', 'raw']);
  });

  // regression: the quality export keeps its banner, the all-projects scope and the unavailable-overview line
  it('regression: the export keeps its banner, scope identity and the unavailable-overview line', () => {
    const text = buildQualityDiagnosticsReport(input, ctx);
    expect(text.startsWith('# Product Quality diagnostics\n\n-- Environment --')).toBe(true);
    expect(text).toContain('projectId: all projects');
    expect(text).toContain('overviewUnavailable: offline');
    expect(text.endsWith('[]')).toBe(true);
  });
});
