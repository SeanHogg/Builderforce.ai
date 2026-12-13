import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

/**
 * WC-G023: ONE alarm serves the session schedule and every object schedule — the wake is armed for the instant
 * `nextRunAt` answered, and `fireDue` (not `fire`) is told THAT instant, so what is due is read at it.
 */
vi.mock('../../application/observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const { SessionScheduleDO } = await import('./SessionScheduleDO');
const { SCHEDULE_FLOOR_MINUTES } = await import('../../application/schedule/sessionSchedule');
type Deps = import('./SessionScheduleDO').SessionScheduleDeps;

const SESSION = '11111111-2222-4333-8444-555555555555';
const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);

function fakeState() {
  const map = new Map<string, unknown>();
  let alarm: number | null = null;
  const storage = {
    async get<T>(key: string) { return map.get(key) as T | undefined; },
    async put(key: string, value: unknown) { map.set(key, value); },
    async delete(key: string) { return map.delete(key); },
    async setAlarm(at: number) { alarm = at; },
    async deleteAlarm() { alarm = null; },
  };
  return { state: { storage, waitUntil: () => {} } as unknown as DurableObjectState, alarm: () => alarm };
}

describe('SessionScheduleDO — object schedules share the one alarm', () => {
  it('regression: an enabled object schedule arms the session alarm, and the wake is run for the armed instant', async () => {
    const objectDue = new Date(T0 + 15 * 60_000);
    const fireDue = vi.fn(async () => new Date(T0 + 30 * 60_000));
    const fire = vi.fn(async () => null);
    const deps: Deps = { now: () => T0, nextRunAt: vi.fn(async () => objectDue), fire, fireDue };
    const fake = fakeState();
    const object = new SessionScheduleDO(fake.state, {} as Env, deps);

    await object.fetch(new Request('https://session-schedule/arm', { method: 'POST', body: JSON.stringify({ sessionId: SESSION }) }));
    expect(fake.alarm()).toBe(objectDue.getTime());

    await object.alarm();
    expect(fireDue).toHaveBeenCalledWith(SESSION, objectDue.getTime());
    expect(fire).not.toHaveBeenCalled();
    expect(fake.alarm()).toBe(T0 + 30 * 60_000);
  });

  it('regression: after a failed wake the schedule\'s next fire is armed WITH its instant, so the objects due then still run', async () => {
    const due = new Date(T0 + 15 * 60_000);
    const retryAt = new Date(T0 + 20 * 60_000);
    const fireDue = vi.fn(async () => { throw new Error('database down'); });
    const fire = vi.fn(async () => null);
    const nextRunAt = vi.fn(async () => due).mockResolvedValueOnce(due).mockResolvedValueOnce(retryAt);
    const fake = fakeState();
    const object = new SessionScheduleDO(fake.state, {} as Env, { now: () => T0, nextRunAt, fire, fireDue });

    await object.fetch(new Request('https://session-schedule/arm', { method: 'POST', body: JSON.stringify({ sessionId: SESSION }) }));
    await object.alarm();
    expect(fake.alarm()).toBe(retryAt.getTime());

    await object.alarm();
    expect(fireDue).toHaveBeenLastCalledWith(SESSION, retryAt.getTime());
    expect(fire).not.toHaveBeenCalled();
  });

  it('when even the schedule cannot be read, the floor retry carries the failed instant and the error is reported', async () => {
    const due = new Date(T0 + 15 * 60_000);
    const fireDue = vi.fn(async () => { throw new Error('database down'); });
    const nextRunAt = vi.fn(async () => due).mockResolvedValueOnce(due).mockRejectedValueOnce(new Error('schedule unreadable'));
    const fake = fakeState();
    const object = new SessionScheduleDO(fake.state, {} as Env, { now: () => T0, nextRunAt, fire: vi.fn(async () => null), fireDue });

    await object.fetch(new Request('https://session-schedule/arm', { method: 'POST', body: JSON.stringify({ sessionId: SESSION }) }));
    await object.alarm();
    expect(fake.alarm()).toBe(T0 + SCHEDULE_FLOOR_MINUTES * 60_000);
    await object.alarm();
    expect(fireDue).toHaveBeenLastCalledWith(SESSION, due.getTime());
  });
});
