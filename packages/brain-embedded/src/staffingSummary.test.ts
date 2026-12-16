import { describe, it, expect } from 'vitest';
import {
  formatStaffingSummary,
  staffingSummaryInTrace,
  workFiledNotStaffedVerdict,
} from './staffingSummary';
import type { BrainTraceEvent } from './brainTriage';

/** A settled tool step. `result` defaults to a plain success so a caller only states
 *  the thing the case is actually about. */
function tool(label: string, result: unknown = { ok: true }, isError = false): BrainTraceEvent {
  return { ts: '2026-09-15T10:00:00.000Z', category: 'tool', label, result, isError };
}

/** The refusal chat #113 actually got, five times over. */
const MANAGER_403 = { ok: false, error: 'manager role required' };

describe('staffingSummaryInTrace', () => {
  it('tickets filed with the editor\'s local ticket-create are filed-locally, not unstaffed', () => {
    const s = staffingSummaryInTrace([tool('ticket-create', { id: 'u1' }), tool('ticket-create', { id: 'u2' })]);
    expect(s).toMatchObject({ ticketsCreated: 2, filedLocally: 2, verdict: 'filed-locally' });
    const text = formatStaffingSummary(s).join('\n');
    // The work runs HERE; the account import never staffs a synced ticket, so "staffing after it syncs" was false.
    expect(text).toMatch(/the work runs here, by the session and its local sub-agents/i);
    expect(text).toMatch(/sync to the account when sync is on/i);
    expect(text).not.toMatch(/staffing after it syncs/i);
    expect(text).not.toMatch(/nobody is running it/i);
    // A mix with an account ticket is still an unstaffed account ticket.
    expect(staffingSummaryInTrace([tool('ticket-create', { id: 'u1' }), tool('builtin_tasks_create', { id: 3 })]).verdict).toBe('filed-not-staffed');
  });

  it('a run that files work and asks nobody is filed-not-staffed', () => {
    const events = [
      tool('builtin_tasks_create', { ok: true, id: 1 }),
      tool('builtin_tasks_create', { ok: true, id: 2 }),
      tool('builtin_projects_get', { ok: true }),
    ];
    const s = staffingSummaryInTrace(events);
    expect(s.ticketsCreated).toBe(2);
    expect(s.dispatchAttempts).toBe(0);
    expect(s.dispatched).toBe(0);
    expect(s.verdict).toBe('filed-not-staffed');
    // The whole point: the line must SAY it, not leave it to be inferred from two zeroes.
    expect(formatStaffingSummary(s).join('\n')).toMatch(/nobody is running it/i);
  });

  it('chat #113: twelve tickets, every coordination call refused 403', () => {
    const events = [
      ...Array.from({ length: 12 }, (_, i) => tool('builtin_tasks_create', { ok: true, id: i + 1 })),
      tool('builtin_kanban_coordinate', MANAGER_403, true),
      tool('builtin_kanban_coordinate', MANAGER_403, true),
      tool('builtin_kanban_materialize_work_items', MANAGER_403, true),
      tool('builtin_kanban_assess_resource', MANAGER_403, true),
      tool('builtin_kanban_assign_participant', MANAGER_403, true),
    ];
    const s = staffingSummaryInTrace(events);
    expect(s.ticketsCreated).toBe(12);
    expect(s.dispatchAttempts).toBe(5);
    expect(s.dispatched).toBe(0);
    expect(s.dispatchRefusals).toHaveLength(5);
    expect(s.dispatchRefusals[0].message).toBe('manager role required');
    expect(s.verdict).toBe('staffing-refused');
    // Five identical refusals are ONE fact — grouped with a count, not printed five times.
    const verdict = workFiledNotStaffedVerdict(s);
    expect(verdict).toContain('12 ticket(s) created, 0 dispatched');
    expect(verdict).toContain('manager role required ×5');
    expect(verdict).toContain('Nobody is running the work.');
  });

  it('a successful dispatch is staffed', () => {
    const events = [
      tool('builtin_tasks_create', { ok: true, id: 1 }),
      tool('builtin_chats_dispatch_agent', { ok: true, executionId: 9 }),
    ];
    const s = staffingSummaryInTrace(events);
    expect(s.dispatched).toBe(1);
    expect(s.verdict).toBe('staffed');
  });

  it('a 200 that dispatched NOBODY is a refusal, not a success', () => {
    // `autoRun.dispatched:false` is the platform saying "nothing started" in the same
    // breath as an ok result — the case a plain error check reports as staffed.
    const events = [
      tool('builtin_tasks_create', { ok: true, id: 1 }),
      tool('builtin_kanban_coordinate', { ok: true, autoRun: { dispatched: false, detail: 'no capable agent on the project' } }),
    ];
    const s = staffingSummaryInTrace(events);
    expect(s.dispatchAttempts).toBe(1);
    expect(s.dispatched).toBe(0);
    expect(s.dispatchRefusals[0].message).toBe('no capable agent on the project');
    expect(s.verdict).toBe('staffing-refused');
  });

  it('work done HERE in a team agent\'s persona counts as staffed', () => {
    const events: BrainTraceEvent[] = [
      tool('builtin_tasks_create', { ok: true, id: 1 }),
      {
        ts: '2026-09-15T10:01:00.000Z',
        category: 'tool',
        label: 'spawn_agent',
        args: { as_agent: 'Ada', label: 'port the auth middleware' },
        result: JSON.stringify({ ok: true, label: 'as Ada: port the auth middleware' }),
      },
    ];
    const s = staffingSummaryInTrace(events);
    expect(s.personaSubagents).toEqual([{ agent: 'Ada', label: 'port the auth middleware', ok: true }]);
    expect(s.verdict).toBe('staffed');
    expect(formatStaffingSummary(s).join('\n')).toContain('Ada — port the auth middleware');
  });

  it('ignores a delegation that named no persona', () => {
    const events: BrainTraceEvent[] = [
      { ts: '2026-09-15T10:01:00.000Z', category: 'tool', label: 'spawn_agent', args: { task: 'find the middleware' }, result: { ok: true } },
    ];
    expect(staffingSummaryInTrace(events).personaSubagents).toEqual([]);
  });

  const spawn = (agent: string, handle: string): BrainTraceEvent => ({
    ts: '2026-09-15T10:01:00.000Z',
    category: 'tool',
    label: 'spawn_agent',
    args: { as_agent: agent, label: `work for ${agent}` },
    result: { ok: true, handle, running: true },
  });
  const wait = (...reports: Array<{ handle: string; state: string }>): BrainTraceEvent =>
    tool('wait_agents', JSON.stringify({ ok: true, reports }));

  it('regression: a spawned persona whose wait_agents report is failed is not ok, and the verdict is not staffed', () => {
    const s = staffingSummaryInTrace([
      spawn('claude-code', 'a1'),
      spawn('codex', 'a2'),
      wait({ handle: 'a1', state: 'failed' }, { handle: 'a2', state: 'failed' }),
    ]);
    expect(s.personaSubagents.map((p) => [p.ok, p.state])).toEqual([[false, 'failed'], [false, 'failed']]);
    expect(s.verdict).not.toBe('staffed');
    expect(formatStaffingSummary(s).join('\n')).toContain('(failed)');
  });

  it('regression: a later done report overrides an earlier failed one for the same handle', () => {
    const s = staffingSummaryInTrace([
      spawn('codex', 'a1'),
      wait({ handle: 'a1', state: 'failed' }),
      wait({ handle: 'a1', state: 'done' }),
    ]);
    expect(s.personaSubagents[0]).toMatchObject({ ok: true, state: 'done' });
    expect(s.verdict).toBe('staffed');
  });

  it('regression: a spawn with no wait report yet stays ok', () => {
    const s = staffingSummaryInTrace([spawn('codex', 'a1'), wait({ handle: 'zz', state: 'failed' })]);
    expect(s.personaSubagents[0].ok).toBe(true);
    expect(s.personaSubagents[0].state).toBeUndefined();
    expect(s.verdict).toBe('staffed');
  });

  it('a plain question files nothing and staffs nobody — and says nothing about it', () => {
    const events = [tool('builtin_projects_list', { ok: true, projects: [] })];
    const s = staffingSummaryInTrace(events);
    expect(s.verdict).toBe('no-work-filed');
    // A conversational run must not grow a staffing paragraph it has no use for.
    expect(formatStaffingSummary(s)).toEqual([]);
  });
});
