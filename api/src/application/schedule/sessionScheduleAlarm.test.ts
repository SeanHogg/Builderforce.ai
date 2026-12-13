import { describe, expect, it, vi } from 'vitest';
import { outcomeOfContainerReply } from './runSessionInContainer';
import { settleAlarm, type SessionScheduleDeps } from './sessionScheduleAlarm';
import { SCHEDULE_FLOOR_MINUTES } from './sessionSchedule';

const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const NEXT = new Date(T0 + 3_600_000);

function depsOf(over: Partial<SessionScheduleDeps> = {}): SessionScheduleDeps {
  return { now: () => T0, nextRunAt: vi.fn(async () => NEXT), fire: vi.fn(async () => NEXT), ...over };
}

describe('settleAlarm', () => {
  it('regression: a wake armed for an instant runs what was due AT it, and re-arms for the run\'s next fire', async () => {
    const fireDue = vi.fn(async () => NEXT);
    const deps = depsOf({ fireDue });
    expect(await settleAlarm(deps, { sessionId: 's1', dueAt: T0 }, vi.fn())).toEqual({ next: NEXT });
    expect(fireDue).toHaveBeenCalledWith('s1', T0);
    expect(deps.fire).not.toHaveBeenCalled();
  });

  it('a cursor without an instant runs the session-level fire', async () => {
    const deps = depsOf();
    await settleAlarm(deps, { sessionId: 's1' }, vi.fn());
    expect(deps.fire).toHaveBeenCalledWith('s1');
  });

  it('regression: a run that cannot be recorded is reported and the schedule is read again for its next fire', async () => {
    const report = vi.fn();
    const deps = depsOf({ fire: vi.fn(async () => { throw new Error('db down'); }) });
    expect(await settleAlarm(deps, { sessionId: 's1' }, report)).toEqual({ next: NEXT });
    expect(report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'alarm' }));
  });

  it('regression: when even the schedule cannot be read the retry is one floor interval out, for the instant that failed', async () => {
    const report = vi.fn();
    const down = async () => { throw new Error('db down'); };
    const deps = depsOf({ fire: vi.fn(down), nextRunAt: vi.fn(down) });
    const arming = await settleAlarm(deps, { sessionId: 's1', dueAt: T0 }, report);
    expect(arming).toEqual({ next: new Date(T0 + SCHEDULE_FLOOR_MINUTES * 60_000), dueAt: T0 });
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenLastCalledWith(expect.any(Error), expect.objectContaining({ operation: 'alarm.nextRunAt' }));
  });
});

describe('outcomeOfContainerReply', () => {
  it('a succeeded answer on an ok reply is a success carrying its detail', async () => {
    expect(await outcomeOfContainerReply(Response.json({ status: 'succeeded', detail: 'done' }))).toEqual({ status: 'succeeded', detail: 'done' });
  });

  it('regression: an unreadable reply is a failed run whose record carries why', async () => {
    const outcome = await outcomeOfContainerReply(new Response('<html>', { status: 502 }));
    expect(outcome.status).toBe('failed');
    expect(outcome.detail).toContain('not JSON (502)');
  });

  it('a non-succeeded answer fails with its own detail, or the status', async () => {
    expect(await outcomeOfContainerReply(Response.json({ status: 'failed', detail: 'ceiling' }))).toEqual({ status: 'failed', detail: 'ceiling' });
    expect(await outcomeOfContainerReply(Response.json({}, { status: 500 }))).toEqual({ status: 'failed', detail: 'session container answered 500' });
  });
});
