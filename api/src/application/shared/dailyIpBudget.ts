import type { Env } from '../../env';

export async function consumeDailyIpBudget(prefix: string, limit: number, env: Env, ip: string | null, weight: number): Promise<boolean> {
  const kv = env.AUTH_CACHE_KV;
  if (!kv || !ip) return true;
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const key = `${prefix}:ip:${day}:${ip}`;
  try {
    const current = Number((await kv.get(key)) ?? '0');
    if (current >= limit) return false;
    await kv.put(key, String(current + weight), { expirationTtl: 86_400 });
  } catch {
    // Both callers intentionally fail open when KV is unavailable.
    return true;
  }
  return true;
}
