import type { Env } from '../../env';

/**
 * Platform-wide per-operation switches (the Operations page's enable toggle). Stored in KV so a run
 * can read them without waking Postgres. Missing/corrupt state fails open: existing deployments keep
 * running until an operator explicitly disables an operation. Keys are operation registry keys.
 */
const CRON_CONTROLS_KV_KEY = 'cron-controls:v1';

type CronControlState = Record<string, boolean>;

export async function readCronControls(env: Pick<Env, 'AUTH_CACHE_KV'>): Promise<CronControlState> {
  if (!env.AUTH_CACHE_KV) return {};
  try {
    const value = await env.AUTH_CACHE_KV.get(CRON_CONTROLS_KV_KEY, 'json');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).filter(([, enabled]) => typeof enabled === 'boolean'),
    ) as CronControlState;
  } catch {
    // A control-plane outage must not silently turn off maintenance and safety jobs.
    return {};
  }
}

export function cronSweepEnabled(controls: CronControlState, key: string): boolean {
  return controls[key] !== false;
}

export async function writeCronControl(
  env: Pick<Env, 'AUTH_CACHE_KV'>,
  key: string,
  enabled: boolean,
): Promise<CronControlState> {
  if (!env.AUTH_CACHE_KV) throw new Error('AUTH_CACHE_KV is not bound; operation controls cannot be persisted.');
  const controls = await readCronControls(env);
  controls[key] = enabled;
  await env.AUTH_CACHE_KV.put(CRON_CONTROLS_KV_KEY, JSON.stringify(controls));
  return controls;
}
