import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import CronPanel from './CronPanel';
import { adminApi, type AdminCronRunResult, type AdminCronState } from '@/lib/adminApi';

/**
 * The panel exists so an operator can answer "did the scheduled sweep run, and what
 * did it do?" without `wrangler tail` and without waiting out the KV work-gate. So
 * the states worth pinning are: the gate's decision is legible (including that an
 * IDLE gate is not the same as "nothing pending"), forcing a sweep that spends
 * tokens is confirmed first, and a sweep that outlives the response deadline reads
 * as still-running rather than failed.
 *
 * Copy is the passthrough key under the global next-intl mock (src/test/setup.ts).
 */

const confirmSpy = vi.fn();
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => confirmSpy }));

const state = (
  over: Partial<AdminCronState['gate']> = {},
  scheduleStall: AdminCronState['scheduleStall'] = null,
): AdminCronState => ({
  now: '2026-07-26T12:00:00.000Z',
  gate: {
    wouldRun: true,
    reason: 'floor',
    floorDue: true,
    floorIntervalMs: 1_800_000,
    floorIntervalOverridden: false,
    lastFloorSweepAt: '2026-07-26T11:20:00.000Z',
    nextFloorDueAt: '2026-07-26T11:50:00.000Z',
    nextDueAt: '2026-07-26T12:05:00.000Z',
    dueState: 'future',
    kvBound: true,
    ...over,
  },
  scheduleStall,
  cadences: [
    { cadence: 'frequent', cron: null, sweeps: 2 },
    { cadence: 'daily', cron: '0 9 * * *', sweeps: 1 },
  ],
  sweeps: [
    { key: 'manager', cadence: 'frequent', description: 'AI Manager pass.', dispatches: true, available: true, enabled: true },
    { key: 'exec-reaper', cadence: 'frequent', description: 'Fail stranded executions.', dispatches: false, available: true, enabled: true },
    { key: 'demo-reseed', cadence: 'daily', description: 'Reseed demo tenants.', dispatches: false, available: false, enabled: true },
  ],
  controlsPersisted: true,
});

const runResult = (over: Partial<AdminCronRunResult> = {}): AdminCronRunResult => ({
  target: 'exec-reaper',
  kind: 'sweep',
  ranAt: '2026-07-26T12:00:01.000Z',
  totalMs: 812,
  dispatchesReserved: 0,
  results: [{ key: 'exec-reaper', cadence: 'frequent', ok: true, ms: 810, summary: 'failed=2' }],
  ...over,
});

describe('CronPanel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    confirmSpy.mockReset();
    vi.spyOn(adminApi, 'cronState').mockResolvedValue(state());
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('lists the registered sweeps under their cadence with the gate decision', async () => {
    render(<CronPanel />);
    expect(await screen.findByText('manager')).toBeInTheDocument();
    expect(screen.getByText('exec-reaper')).toBeInTheDocument();
    // The frequent group has no cron expression of its own — it is the work-gated tick.
    expect(screen.getByText('admin.cron.cadence.everyFiveMinutes')).toBeInTheDocument();
    expect(screen.getByText('0 9 * * *')).toBeInTheDocument();
    expect(screen.getByText('admin.cron.gate.wouldRun')).toBeInTheDocument();
    // A sweep the environment disables is labelled rather than silently missing.
    expect(screen.getByText('admin.cron.badge.unavailable')).toBeInTheDocument();
  });

  it('regression: a manual-cadence sweep (ai-brief) is listed with its own label and a Run now button, not hidden', async () => {
    const base = state();
    vi.spyOn(adminApi, 'cronState').mockResolvedValue({
      ...base,
      cadences: [...base.cadences, { cadence: 'manual', cron: null, sweeps: 1 }],
      sweeps: [...base.sweeps, { key: 'ai-brief', cadence: 'manual', description: 'Advance the Daily AI Brief.', dispatches: false, available: true, enabled: true }],
    });
    const run = vi.spyOn(adminApi, 'cronRun').mockResolvedValue(runResult({
      target: 'ai-brief',
      results: [{ key: 'ai-brief', cadence: 'manual', ok: true, ms: 50, summary: 'stages=3' }],
    }));
    render(<CronPanel />);
    expect(await screen.findByText('ai-brief')).toBeInTheDocument();
    expect(screen.getByText(/admin\.cron\.cadence\.manual$/)).toBeInTheDocument();
    // A manual group has no cron expression: it says so rather than claiming the 5-minute tick.
    expect(screen.getByText('admin.cron.cadence.manualNoCron')).toBeInTheDocument();
    const row = screen.getByText('ai-brief').closest('tr')!;
    await act(async () => { fireEvent.click(row.querySelector('button')!); });
    await waitFor(() => expect(run).toHaveBeenCalledWith('ai-brief'));
    expect(await screen.findByText('stages=3')).toBeInTheDocument();
  });

  /**
   * The non-obvious failure this panel was built for: an idle gate reads as healthy
   * but means "nothing signalled", and a board of stalled tickets never signals.
   */
  it('explains an idle gate instead of just reporting it', async () => {
    vi.spyOn(adminApi, 'cronState').mockResolvedValue(state({ wouldRun: false, reason: 'idle', floorDue: false }));
    render(<CronPanel />);
    expect(await screen.findByText('admin.cron.gate.wouldSkip')).toBeInTheDocument();
    expect(screen.getByText('admin.cron.gate.explainIdle')).toBeInTheDocument();
  });

  it('runs a non-dispatching sweep without a confirmation and shows its summary', async () => {
    const run = vi.spyOn(adminApi, 'cronRun').mockResolvedValue(runResult());
    render(<CronPanel />);
    await screen.findByText('exec-reaper');
    const row = screen.getByText('exec-reaper').closest('tr')!;
    await act(async () => { fireEvent.click(row.querySelector('button')!); });
    await waitFor(() => expect(run).toHaveBeenCalledWith('exec-reaper'));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(await screen.findByText('failed=2')).toBeInTheDocument();
  });

  /** A forced sweep that dispatches spends tokens across every tenant — never on one click. */
  it('confirms before forcing a sweep that starts agent runs, and honours a decline', async () => {
    const run = vi.spyOn(adminApi, 'cronRun').mockResolvedValue(runResult());
    confirmSpy.mockResolvedValue(false);
    render(<CronPanel />);
    await screen.findByText('manager');
    const row = screen.getByText('manager').closest('tr')!;
    await act(async () => { fireEvent.click(row.querySelector('button')!); });
    await waitFor(() => expect(confirmSpy).toHaveBeenCalled());
    expect(run).not.toHaveBeenCalled();
  });

  it('runs the dispatching sweep once confirmed', async () => {
    const run = vi.spyOn(adminApi, 'cronRun').mockResolvedValue(runResult({
      target: 'manager',
      dispatchesReserved: 3,
      results: [{ key: 'manager', cadence: 'frequent', ok: true, ms: 4_100, summary: 'managed=2 dispatched=3' }],
    }));
    confirmSpy.mockResolvedValue(true);
    render(<CronPanel />);
    await screen.findByText('manager');
    const row = screen.getByText('manager').closest('tr')!;
    await act(async () => { fireEvent.click(row.querySelector('button')!); });
    await waitFor(() => expect(run).toHaveBeenCalledWith('manager'));
    expect(await screen.findByText('managed=2 dispatched=3')).toBeInTheDocument();
  });

  /** timedOut is "still running", NOT a failure — the request answered, the sweep didn't. */
  it('reports a deadline overrun as still-running rather than failed', async () => {
    vi.spyOn(adminApi, 'cronRun').mockResolvedValue(runResult({
      results: [{ key: 'exec-reaper', cadence: 'frequent', ok: true, ms: 20_000, summary: null, timedOut: true }],
    }));
    render(<CronPanel />);
    await screen.findByText('exec-reaper');
    const row = screen.getByText('exec-reaper').closest('tr')!;
    await act(async () => { fireEvent.click(row.querySelector('button')!); });
    expect(await screen.findByText(/admin\.cron\.outcome\.timedOut 20000/)).toBeInTheDocument();
  });

  it('surfaces a failed sweep with its error', async () => {
    vi.spyOn(adminApi, 'cronRun').mockResolvedValue(runResult({
      results: [{ key: 'exec-reaper', cadence: 'frequent', ok: false, ms: 90, summary: null, error: 'neon unreachable' }],
    }));
    render(<CronPanel />);
    await screen.findByText('exec-reaper');
    const row = screen.getByText('exec-reaper').closest('tr')!;
    await act(async () => { fireEvent.click(row.querySelector('button')!); });
    expect(await screen.findByText(/neon unreachable/)).toBeInTheDocument();
  });

  /** Signalling is the ONLY way to exercise the gate — the force-run bypasses it. */
  it('arms the work-gate signal for the next real tick', async () => {
    const signal = vi.spyOn(adminApi, 'cronSignal').mockResolvedValue({ ok: true, gate: { wouldRun: true, reason: 'signal' } });
    render(<CronPanel />);
    const signalBtn = await screen.findByText('admin.cron.actions.signal');
    await act(async () => { fireEvent.click(signalBtn); });
    await waitFor(() => expect(signal).toHaveBeenCalled());
    expect(await screen.findByText('admin.cron.gate.signalled')).toBeInTheDocument();
  });

  it('disables signalling when KV is unbound, because the gate already fails open', async () => {
    vi.spyOn(adminApi, 'cronState').mockResolvedValue(state({ kvBound: false }));
    render(<CronPanel />);
    const button = await screen.findByText('admin.cron.actions.signal');
    expect(button.closest('button')).toBeDisabled();
    expect(screen.getAllByText('admin.cron.gate.kvUnbound').length).toBeGreaterThan(0);
  });

  /**
   * "Jammed" and "idle" look identical everywhere else — the gate declines to act on
   * an ancient due time and reports `idle` for it, which is correct behaviour and
   * completely invisible. The banner is the only thing that tells the two apart.
   */
  it('shows the stall banner, naming each jammed table, when scheduled work is stuck', async () => {
    vi.spyOn(adminApi, 'cronState').mockResolvedValue(state(
      { wouldRun: false, reason: 'idle', dueState: 'stuck', nextDueAt: '2026-07-26T08:00:00.000Z' },
      {
        jammedSince: '2026-07-26T09:00:00.000Z',
        observedAt: '2026-07-26T12:00:00.000Z',
        observations: 7,
        tables: [
          { table: 'report_schedules', dueAt: '2026-07-26T08:00:00.000Z', overdueMs: 14_400_000 },
          { table: 'qa_schedules', dueAt: '2026-07-26T09:30:00.000Z', overdueMs: 9_000_000 },
        ],
      },
    ));
    render(<CronPanel />);
    // The next-intl mock echoes the key plus its params, so the count and each
    // relation name are asserted through it.
    expect(await screen.findByText(/admin\.cron\.stall\.heading 2/)).toBeInTheDocument();
    expect(screen.getByText('report_schedules')).toBeInTheDocument();
    expect(screen.getByText('qa_schedules')).toBeInTheDocument();
    expect(screen.getByText('admin.cron.stall.explain')).toBeInTheDocument();
  });

  /** A healthy platform must not show a jam warning it has to explain away. */
  it('hides the stall banner when nothing is stuck', async () => {
    render(<CronPanel />);
    await screen.findByText('exec-reaper');
    expect(screen.queryByText(/admin\.cron\.stall\.heading/)).not.toBeInTheDocument();
    expect(screen.getByText('admin.cron.gate.dueState.future')).toBeInTheDocument();
  });

  it('pauses and resumes an individual sweep', async () => {
    const toggle = vi.spyOn(adminApi, 'cronSetEnabled').mockResolvedValue({ key: 'manager', enabled: false });
    render(<CronPanel />);
    const checkbox = await screen.findByLabelText(/manager/);
    await act(async () => { fireEvent.click(checkbox); });
    await waitFor(() => expect(toggle).toHaveBeenCalledWith('manager', false));
  });
});
