/**
 * THE TENANT WINDOWS — every per-tenant rolling window the product needs, as DATA on the one
 * windowed counter (`TenantRateLimiterDO` through {@link checkSlidingWindow}).
 *
 *   • `auto`     Auto's rolling 5-hour request window. Auto spends no credits, so this window is
 *                what bounds it; the ceiling is the plan's `autoRequestsPer5Hours`.
 *   • `dispatch` the per-tenant dispatch window for event-triggered runs. With nothing on a
 *                clock there is no tick to hold a budget, so a trigger would otherwise start
 *                with a fresh budget every time; the window is what makes the ceiling real.
 *
 * Adding a window is one entry in {@link TENANT_WINDOWS}: no new DO class, no new counter, no new
 * copy of the request shape. A window is one DO instance per (window, tenant), so two windows never
 * share a count. The counter is memory-first inside the DO and persists on a coarse interval, never
 * per request.
 *
 * FAILS OPEN, like every caller of the counter: no binding, or an unreachable DO, admits the call
 * (see `slidingWindow.ts`). A window protects a free tier; it is not a second point of failure.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import { HOUR_MS, MINUTE_MS } from '../../domain/shared/time';
import { UNLIMITED } from '../../domain/tenant/limitResolver';
import { resolveSubjectLimits } from '../../domain/tenant/tenantLimits';
import { parsePlan } from '../../domain/tenant/effectivePlan';
import type { AutoWindowPort, AutoWindowVerdict } from '../credits/autoWindowPort';
import { checkSlidingWindow, type SlidingWindowEnv } from './slidingWindow';

export interface TenantWindowDef {
  windowMs: number;
  /** Units the window admits for a tenant on `plan`; -1 = unlimited. */
  limitFor: (plan: PlanTier) => number;
}

/** Dispatches one tenant may start per dispatch window, whatever its plan. */
export const TENANT_DISPATCHES_PER_WINDOW = 25;

export const TENANT_WINDOWS = {
  auto: {
    windowMs: 5 * HOUR_MS,
    limitFor: (plan) => resolveSubjectLimits(parsePlan(plan)).autoRequestsPer5Hours,
  },
  dispatch: {
    windowMs: 5 * MINUTE_MS,
    limitFor: (_plan: PlanTier) => TENANT_DISPATCHES_PER_WINDOW,
  },
} as const satisfies Record<string, TenantWindowDef>;

export type TenantWindowName = keyof typeof TENANT_WINDOWS;

export interface TenantWindowVerdict {
  allowed: boolean;
  /** Units used in the window, counting this one when allowed. */
  used: number;
  limit: number;
  /** When the oldest counted unit ages out and the window reopens (ISO). */
  resetsAt: string;
}

/**
 * Count `cost` units against a tenant's window. Null when no counter is bound (the window is not
 * enforced); an unlimited window admits without a round trip.
 */
export async function admitTenantWindow(
  env: SlidingWindowEnv,
  name: TenantWindowName,
  tenantId: number,
  plan: PlanTier = 'free',
  cost = 1,
): Promise<TenantWindowVerdict | null> {
  const def: TenantWindowDef = TENANT_WINDOWS[name];
  const limit = def.limitFor(plan);
  if (limit === UNLIMITED) return { allowed: true, used: 0, limit, resetsAt: new Date().toISOString() };
  const verdict = await checkSlidingWindow(env, `${name}:${tenantId}`, limit, def.windowMs, cost);
  if (!verdict) return null;
  return {
    allowed: verdict.allowed,
    used: verdict.current,
    limit: verdict.limit,
    resetsAt: verdict.freesAt ?? verdict.resetAt,
  };
}

/** The {@link AutoWindowPort} the rate-limiter DO backs; bound at worker start. */
export const tenantWindowAutoPort: AutoWindowPort = {
  async admit(env, tenantId, plan): Promise<AutoWindowVerdict> {
    const verdict = await admitTenantWindow(env, 'auto', tenantId, plan);
    if (!verdict) return { allowed: true, used: 0, limit: 0 };
    return {
      allowed: verdict.allowed,
      used: verdict.used,
      limit: verdict.limit,
      ...(verdict.allowed ? {} : { resetsAt: verdict.resetsAt }),
    };
  },
};
