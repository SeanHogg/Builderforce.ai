/**
 * THE AUTO WINDOW PORT — Auto's rolling request window, as an interface routing depends on.
 *
 * Auto routes to free vendor tiers and spends no credits, so what bounds it is a rolling
 * request window per tenant rather than a meter. The window's state lives in the tenant's
 * rate-limiter Durable Object; routing must not import a Durable Object, so it asks this
 * port. The DO-backed implementation is registered at the composition root through
 * {@link bindAutoWindow}; until one is bound, {@link autoWindow} admits every request (the
 * window is not enforced), which is what a deployment without the DO binding gets.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import type { Env } from '../../env';

export interface AutoWindowVerdict {
  /** The request may be served by Auto. */
  allowed: boolean;
  /** Requests used inside the window, counting this one when allowed. */
  used: number;
  /** The window's request ceiling for the tenant's plan. */
  limit: number;
  /** When the oldest request ages out and the window reopens (ISO); set when refused. */
  resetsAt?: string;
}

export interface AutoWindowPort {
  /** Count one Auto request against the tenant's window and say whether it is allowed. */
  admit(env: Env, tenantId: number, plan: PlanTier): Promise<AutoWindowVerdict>;
}

const OPEN_WINDOW: AutoWindowPort = {
  admit: async () => ({ allowed: true, used: 0, limit: 0 }),
};

let bound: AutoWindowPort = OPEN_WINDOW;

/** Register the real window (the rate-limiter DO adapter). Called once at startup. */
export function bindAutoWindow(port: AutoWindowPort): void {
  bound = port;
}

/** The window routing consults; open until one is bound. */
export const autoWindow: AutoWindowPort = {
  admit: (env, tenantId, plan) => bound.admit(env, tenantId, plan),
};
