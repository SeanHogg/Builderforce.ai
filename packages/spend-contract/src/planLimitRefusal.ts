/**
 * THE PLAN-LIMIT REFUSAL — the one 402 body every plan allowance and wallet gate answers
 * with, declared ONCE for the api (which builds it) and the frontend (which opens one
 * `PlanLimitWall` from it).
 *
 * A refusal carries a stable `code`, never prose: the wall's copy comes from the client's
 * own catalogs (`planLimitWall.<code>.title|body`), with the numbers interpolated from
 * `used` / `limit` / `resetsAt`. 429 is reserved for true rate limiting.
 */
import type { PlanTier } from './plan.js';

export const PLAN_LIMIT_CODES = [
  /** A paid model is blocked at zero credits; Auto still works. */
  'ai_credits_exhausted',
  /** A shell run is blocked: the container-minute allowance is used AND credits are at zero. */
  'container_minutes_exhausted',
  /** A capped writer is blocked at the data cap. */
  'storage_cap_reached',
  /** A Free-plan BYO call with no credits for the per-call service fee. */
  'byo_fee_unfunded',
  /** An API key whose `api_usd` balance cannot cover the hold. */
  'api_balance_exhausted',
  /** An API key past its per-key monthly budget. */
  'api_key_budget_exceeded',
  /** A feature or resource count the plan does not include (replaces ad-hoc "Upgrade to Pro…" strings). */
  'plan_feature_unavailable',
  /** Auto's rolling request window is used up (`resetsAt` says when it reopens). */
  'auto_window_exhausted',
  /** The plan's daily token burst guard (or an AgentHost's own daily cap) is spent; it resets at `resetsAt`. */
  'daily_token_limit_reached',
  /** A seat's owner-set monthly spend cap is reached; it resets at `resetsAt`. */
  'seat_spend_cap_reached',
  /** The workspace's monthly error-event allowance is used; new error ingest stops until `resetsAt`. */
  'error_events_cap_reached',
  /** A live canvas already has the plan's number of realtime editors; this editor reopens as view-only. */
  'realtime_editor_limit_reached',
  /** The workspace's monthly outbound-fetch allowance (the Brain's `/fetch-url`) is used; it resets at `resetsAt`. */
  'outbound_fetches_cap_reached',
  /** The workspace's monthly feedback-submission allowance is used; new submissions stop until `resetsAt`. */
  'feedback_submissions_cap_reached',
] as const;
export type PlanLimitCode = (typeof PLAN_LIMIT_CODES)[number];

export type PlanLimitUnit = 'credits' | 'minutes' | 'bytes' | 'requests' | 'usd_cents' | 'tokens' | 'events' | 'editors';
export type PlanLimitAction = 'upgrade' | 'buy_credits' | 'top_up_api' | 'manage_storage';

export interface PlanLimitRefusal {
  /** Same value as `code`, for older clients that read `error`. */
  error: PlanLimitCode;
  code: PlanLimitCode;
  plan: PlanTier;
  /** In the meter's unit. */
  used?: number;
  limit?: number;
  unit?: PlanLimitUnit;
  /** ISO instant a window or period resets. */
  resetsAt?: string;
  actions: PlanLimitAction[];
  /**
   * Absolute URL of the page that answers `top_up_api` — set on `api_balance_exhausted`, so an API
   * client that is not the web app (a script, an SDK) can show the person where to top up.
   */
  topUpUrl?: string;
}

/** The app path where an API balance is topped up — the web wall's `top_up_api` button and the 402's `topUpUrl`. */
export const API_TOP_UP_PATH = '/settings/api-keys';

/** True when `raw` names one of the {@link PLAN_LIMIT_CODES}. */
export function isPlanLimitCode(raw: unknown): raw is PlanLimitCode {
  return typeof raw === 'string' && (PLAN_LIMIT_CODES as readonly string[]).includes(raw);
}

const CODE_ALTERNATION = PLAN_LIMIT_CODES.join('|');
/** A message that LEADS with a code and a colon: `container_minutes_exhausted: …` (how a failed run records it). */
const LEADING_CODE = new RegExp(`^\\s*(${CODE_ALTERNATION})\\s*:`);
/** A JSON fragment naming the code: `{"code":"ai_credits_exhausted"}` (a gateway body quoted into a failure). */
const JSON_CODE = new RegExp(`"code"\\s*:\\s*"(${CODE_ALTERNATION})"`);

/**
 * The {@link PlanLimitCode} a free-text failure message carries, or null. Reads a leading `<code>:` or a
 * `"code":"<code>"` JSON fragment only — a code merely mentioned mid-sentence is not a refusal.
 */
export function planLimitCodeOfMessage(text: string | null | undefined): PlanLimitCode | null {
  if (!text) return null;
  const hit = LEADING_CODE.exec(text) ?? JSON_CODE.exec(text);
  return hit ? (hit[1] as PlanLimitCode) : null;
}

/** True when a parsed 402 body is a {@link PlanLimitRefusal} the wall can render. */
export function isPlanLimitRefusal(body: unknown): body is PlanLimitRefusal {
  if (body == null || typeof body !== 'object') return false;
  const candidate = body as { code?: unknown; actions?: unknown };
  return isPlanLimitCode(candidate.code) && Array.isArray(candidate.actions);
}

/** What a gate supplies; `error` is derived from `code`. */
export type PlanLimitRefusalInput = Omit<PlanLimitRefusal, 'error'>;

/** Build the body from a gate's facts — the one place `error` is filled from `code`. */
export function buildPlanLimitRefusal(input: PlanLimitRefusalInput): PlanLimitRefusal {
  return { error: input.code, ...input };
}
