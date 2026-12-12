import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

/**
 * The per-session alarm (Agent World phase F): `POST /arm` arms the alarm for the schedule's
 * next fire, the alarm runs the session once and re-arms, and a null next fire disarms.
 * Driven through the injectable {@link SessionScheduleDeps} with a fake clock and an
 * in-memory storage — no database, no container.
 */
vi.mock('../../application/observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const { SessionScheduleDO } = await import('./SessionScheduleDO');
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
  return {
    state: { storage, waitUntil: () => {} } as unknown as DurableObjectState,
    alarm: () => alarm,
    stored: () => map,
  };
}

function build(deps: Partial<Deps> = {}) {
  let clock = T0;
  const full: Deps = {
    now: () => clock,
    nextRunAt: vi.fn(async () => new Date(clock + 60 * 60_000)),
    fire: vi.fn(async () => new Date(clock + 60 * 60_000)),
    ...deps,
  };
  const fake = fakeState();
  const object = new SessionScheduleDO(fake.state, {} as Env, full);
  return { object, deps: full, fake, advance: (ms: number) => { clock += ms; } };
}

const arm = (object: InstanceType<typeof SessionScheduleDO>, sessionId = SESSION) =>
  object.fetch(new Request('https://session-schedule/arm', { method: 'POST', body: JSON.stringify({ sessionId }) }));

describe('SessionScheduleDO', () => {
  it('arm sets the alarm for the schedule’s next fire and answers it', async () => {
    const { object, fake, deps } = build();
    const res = await arm(object);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ nextRunAt: new Date(T0 + 3_600_000).toISOString() });
    expect(deps.nextRunAt).toHaveBeenCalledWith(SESSION);
    expect(fake.alarm()).toBe(T0 + 3_600_000);
  });

  it('the alarm fires the session once, then re-arms for the next fire', async () => {
    const { object, fake, deps, advance } = build();
    await arm(object);
    advance(3_600_000);
    await object.alarm();
    expect(deps.fire).toHaveBeenCalledTimes(1);
    expect(deps.fire).toHaveBeenCalledWith(SESSION);
    expect(fake.alarm()).toBe(T0 + 2 * 3_600_000);
  });

  it('a null next fire disarms (the alarm is deleted and the session forgotten)', async () => {
    const fire = vi.fn(async () => null);
    const { object, fake } = build({ fire });
    await arm(object);
    await object.alarm();
    expect(fire).toHaveBeenCalledTimes(1);
    expect(fake.alarm()).toBeNull();
    expect(fake.stored().size).toBe(0);
    // A later alarm (none should come) has nothing to run.
    await object.alarm();
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('arming a schedule that is off disarms', async () => {
    const { object, fake } = build({ nextRunAt: vi.fn(async () => null) });
    const res = await arm(object);
    expect(await res.json()).toEqual({ nextRunAt: null });
    expect(fake.alarm()).toBeNull();
  });

  it('a run that cannot be recorded keeps the schedule alive at its next fire', async () => {
    const { object, fake } = build({ fire: vi.fn(async () => { throw new Error('db down'); }) });
    await arm(object);
    await object.alarm();
    expect(fake.alarm()).toBe(T0 + 3_600_000);
  });

  it('rejects an arm without a session id', async () => {
    const { object } = build();
    const res = await object.fetch(new Request('https://session-schedule/arm', { method: 'POST', body: '{}' }));
    expect(res.status).toBe(400);
  });
});
