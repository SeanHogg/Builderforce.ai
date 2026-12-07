/**
 * THE ROUTER AS A PRODUCT — `model: "builderforce/auto"` on the public API.
 *
 * The router itself is not new: with `modelStrict` unset the request's `model` is only a hint and
 * `resolveRouting` picks the pool and orders it (task class, role, context fit, learned rankings,
 * catalog price). What this module adds is its PUBLIC NAME and the two request fields around it:
 *
 *  - `model: "builderforce/auto"`  hands the choice to the router (no model is pinned);
 *  - `strict`                      the public name of `modelStrict`: pin exactly the named model;
 *  - `baseline: "<vendor>/<model>"` the model the savings are measured against.
 *
 * The baseline is the request's, else the API key's default, else the platform default — the
 * strongest model of the call's shape. `x-builderforce-*` headers return what the router did.
 */
import { isModelRole } from '@builderforce/agent-tools';
import { allVendorFlagships } from './vendors';

/** The router's public model id, listed in `/v1/models` and `/v1/catalog`. */
export const ROUTER_MODEL_ID = 'builderforce/auto';

/** Longest baseline id accepted — an OpenRouter-style `vendor/model` slug. */
export const MAX_BASELINE_LENGTH = 200;

/** The headers a router call answers with. */
export const ROUTER_HEADERS = {
  routedModel: 'x-builderforce-routed-model',
  baselineModel: 'x-builderforce-baseline-model',
  baselineCost: 'x-builderforce-baseline-cost',
  saved: 'x-builderforce-saved',
  /** `reason=cents;…` — what the call was charged, per line, in `api_usd` cents. */
  chargeLines: 'x-builderforce-charge-lines',
  /** Total `api_usd` cents the call was charged. */
  charged: 'x-builderforce-charged',
} as const;

/** The vendor the platform default baseline is read from (the first vendor declaring flagships stands in when it declares none). */
const BASELINE_VENDOR = 'openrouter';

/** Roles whose turns are agentic code work: their strongest model is the coder flagship. */
const CODING_ROLES = new Set(['code', 'verify']);

export const isRouterModel = (model: unknown): boolean =>
  typeof model === 'string' && model.trim().toLowerCase() === ROUTER_MODEL_ID;

/** A `vendor/model` slug a baseline may be. */
const BASELINE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*\/[A-Za-z0-9][A-Za-z0-9._:/-]*$/;

/** The request's `baseline`: its slug, null when absent, `'invalid'` when present but not a slug. */
export function readBaselineField(body: { baseline?: unknown }): string | null | 'invalid' {
  const raw = body.baseline;
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') return 'invalid';
  const slug = raw.trim();
  return slug.length <= MAX_BASELINE_LENGTH && BASELINE_PATTERN.test(slug) ? slug : 'invalid';
}

export interface RouterRequest {
  /** The caller asked for `builderforce/auto`. */
  routerRequested: boolean;
  /** The request's own baseline, when it named one. */
  requestedBaseline: string | null;
}

/**
 * Normalise a request that names the router: the model is dropped so the router chooses (a hint
 * that names no real model is no hint at all) and a strict pin is meaningless without a model.
 * MUTATES `body`. The `baseline` field is read, then removed — it is gateway-only.
 */
export function applyRouterRequest(body: Record<string, unknown>): RouterRequest | { invalidBaseline: true } {
  const baseline = readBaselineField(body);
  delete body.baseline;
  if (baseline === 'invalid') return { invalidBaseline: true };
  const routerRequested = isRouterModel(body.model);
  if (routerRequested) {
    delete body.model;
    body.modelStrict = false;
    delete body.strict;
  }
  return { routerRequested, requestedBaseline: baseline };
}

/** The platform's default baseline for a role: the strongest model of the call's shape. */
export function platformDefaultBaseline(role: unknown): string {
  const agentic = isModelRole(role) && CODING_ROLES.has(role);
  const all = allVendorFlagships();
  const flagships = all.find((entry) => entry.vendor === BASELINE_VENDOR) ?? all[0];
  const model = (agentic ? flagships?.agentic : flagships?.chat) ?? flagships?.agentic;
  if (!model) throw new Error('No vendor catalog declares a flagship model for the platform default baseline');
  return model;
}

/** The baseline a router call is measured against: the request's, else the key's, else the platform's. */
export function resolveBaselineModel(input: {
  requested: string | null;
  keyDefault: string | null | undefined;
  role: unknown;
}): string {
  return input.requested ?? (input.keyDefault?.trim() || null) ?? platformDefaultBaseline(input.role);
}

/** The router's row in `/v1/catalog` — priced per call, not per token, so the token prices are zero. */
export const ROUTER_CATALOG_ENTRY = {
  id: ROUTER_MODEL_ID,
  name: 'Builderforce Router',
  provider: 'builderforce',
  description:
    'Task-aware routing across the model pool: the routed model\'s billed cost, plus the platform fee, plus a share of what routing saved against your baseline.',
  contextLength: 1_000_000,
  pricing: { prompt: 0, completion: 0 },
  modality: 'text->text',
  inputModalities: ['text'],
  outputModalities: ['text'],
  tier: 'STANDARD',
  routable: true,
  pool: 'pro',
  router: true,
} as const;

/** The router's row in `/v1/models` (the pool-status list). */
export const ROUTER_STATUS_ENTRY = {
  id: ROUTER_MODEL_ID,
  model: ROUTER_MODEL_ID,
  object: 'model',
  owned_by: 'builderforce',
  vendor: 'builderforce',
  router: true,
  preferred: false,
  available: true,
  keyBound: true,
  capabilities: [],
} as const;
