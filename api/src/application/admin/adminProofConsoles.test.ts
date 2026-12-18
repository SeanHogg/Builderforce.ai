import { describe, expect, it } from 'vitest';
import { buildPilotConsole, buildQueueConsole } from './adminProofConsoles';
import { REALIZATION_TARGETS } from '../realization/targets';

const NOW = Date.parse('2026-12-18T12:00:00.000Z');
const minutesAgo = (m: number) => new Date(NOW - m * 60_000);

const base = { tenantId: 7, projectId: 3, tenantName: 'Acme' };

describe('buildQueueConsole', () => {
  it('measures each request against the SLA and counts the overdue ones', () => {
    const view = buildQueueConsole(
      [
        { ...base, id: 2, payload: { ask: 'late one', urgency: 'today' }, email: 'late@x.co', createdAt: minutesAgo(90) },
        { ...base, id: 1, payload: { ask: 'fresh', urgency: 'no-rush' }, email: 'fresh@x.co', createdAt: minutesAgo(5) },
      ],
      NOW,
      60,
    );
    expect(view).toMatchObject({ slaMinutes: 60, waiting: 2, overdue: 1, oldestMinutes: 90 });
    expect(view.rows[0]).toMatchObject({ overdue: true, email: 'late@x.co', tenantName: 'Acme', minutesWaiting: 90 });
    expect(view.rows[1]).toMatchObject({ overdue: false, minutesWaiting: 5 });
  });

  it('is empty-safe and tolerates a non-object payload', () => {
    expect(buildQueueConsole([], NOW)).toMatchObject({ waiting: 0, overdue: 0, oldestMinutes: 0, rows: [] });
    const [row] = buildQueueConsole([{ ...base, id: 1, payload: 'junk', email: null, createdAt: minutesAgo(1) }], NOW).rows;
    expect(row).toMatchObject({ ask: '', urgency: null, email: null });
  });

  it('truncates a long ask', () => {
    const [row] = buildQueueConsole([{ ...base, id: 1, payload: { ask: 'x'.repeat(500) }, email: null, createdAt: minutesAgo(1) }], NOW).rows;
    expect(row!.ask).toHaveLength(240);
  });
});

describe('buildPilotConsole', () => {
  it('computes the very-disappointed share over answered respondents only', () => {
    const view = buildPilotConsole(
      [
        { ...base, id: 3, payload: { who: 'a', disappointed: 'very', used: 'daily', week: 2 }, email: null, createdAt: minutesAgo(1) },
        { ...base, id: 2, payload: { who: 'b', disappointed: 'not', friction: 'slow' }, email: null, createdAt: minutesAgo(2) },
        { ...base, id: 1, payload: { who: 'c' }, email: null, createdAt: minutesAgo(3) },
      ],
      10,
    );
    expect(view).toMatchObject({ cohortSize: 10, responses: 3, veryDisappointedPct: 50 });
    expect(view.rows[0]).toMatchObject({ who: 'a', week: 2 });
    expect(view.rows[2]!.disappointed).toBeNull();
  });

  it('reports no percentage when nobody has answered', () => {
    expect(buildPilotConsole([]).veryDisappointedPct).toBeNull();
  });
});

describe('regression: the proof targets expose no public read of their own data (UX-G008)', () => {
  it.each(['wizard-of-oz', 'pilot'])('%s declares no handler and no page that fetches one', (key) => {
    const target = REALIZATION_TARGETS.find((t) => t.key === key)!;
    const output = target.build({
      spec: { title: 'Acme', sponsor: 's', goal: 'g', capabilities: ['chat'], integrations: [], constraints: [], successCriteria: [] } as never,
      ingressUrl: 'https://api.test/hooks/tok',
    });
    expect(Object.keys(output.handlers)).toEqual([]);
    const markup = Object.values(output.files).join('\n');
    expect(markup).not.toContain('/queue');
    expect(markup).not.toContain('/pilot-report');
    expect(Object.keys(output.files)).not.toContain('console.html');
  });
});
