/**
 * Tell a session's clock that its schedule changed: the session's Durable Object reads the
 * stored schedule and arms (or disarms) its alarm (`infrastructure/relay/SessionScheduleDO.ts`).
 *
 * Without the `SESSION_SCHEDULE` binding (local dev) the schedule is still saved; nothing arms,
 * and the answer says so (`armed: false`).
 */
import type { Env } from '../../env';
import { SESSION_SCHEDULE_PREFIX } from './sessionScheduleInstance';

export async function armSessionSchedule(env: Env, sessionId: string): Promise<{ armed: boolean; nextRunAt: string | null }> {
  const ns = env.SESSION_SCHEDULE;
  if (!ns) return { armed: false, nextRunAt: null };
  const stub = ns.get(ns.idFromName(`${SESSION_SCHEDULE_PREFIX}${sessionId}`));
  const res = await stub.fetch('https://session-schedule/arm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  });
  if (!res.ok) throw new Error(`session schedule answered ${res.status}`);
  const { nextRunAt } = (await res.json()) as { nextRunAt: string | null };
  return { armed: nextRunAt !== null, nextRunAt };
}
