/**
 * PRD 51 decision D3 — model failover by FUNDING. ONE resolver every surface and the
 * gateway call read: who may answer when the model the person asked for fails.
 *
 *   - platform-funded (free plan "Builderforce", Builderforce-paid platform-managed models,
 *     the project's Evermind head) → `internal`: the gateway pool fails over; nothing is
 *     shown, the move is recorded in the trace and diagnostics only (`notify: false`);
 *   - BYO pool (`routingMode: 'byo_pool'`) with MORE than one connected model/account →
 *     `auto-select` across the person's own accounts, only when their setting is on;
 *   - a specifically picked model of the person's own (e.g. through OpenRouter) →
 *     `auto-select` over THEIR ordered failover list (never the picked model), only when
 *     the setting is on AND the list is non-empty;
 *   - otherwise `none`: the turn stops with the remedy banner — no other model answers
 *     silently.
 *
 * The funding KEY is `classifyModelFunding`'s (`chatDiagnostics.ts`), never a second
 * classification. Pure — no I/O; the hosts read the per-user settings
 * (`/api/account/brain-preferences`).
 */

import { cleanByoVendors, orderedByo, MAX_FAILOVER_MODELS, cleanFailoverModelIds } from '@builderforce/model-catalog';
import { classifyModelFunding } from './chatDiagnostics';
import type { RunNoteStep } from './runStore/runNote';
import type { ModelFallbackEvent } from './hostPickFallback';

/** The per-user failover preference — one value, read by every surface. */
export interface FailoverSettings {
  /** "Auto-select another model on failover". Off by default. */
  autoSelectOnFailover: boolean;
  /** The person's ordered failover list for a specifically picked model. Empty by default. */
  failoverModels: string[];
  byoVendors?: string[];
}

export const DEFAULT_FAILOVER_SETTINGS: FailoverSettings = { autoSelectOnFailover: false, failoverModels: [] };

export { MAX_FAILOVER_MODELS };

export type FailoverMode = 'internal' | 'auto-select' | 'none';

export interface FailoverPolicy {
  byoVendors?: string[];
  mode: FailoverMode;
  /** The models tried, in order, when `mode` is `auto-select`; empty otherwise. */
  candidates: string[];
  /** Whether the person is told when a model moved (the one-line notice). */
  notify: boolean;
  /**
   * The policy is `none` only because the funding facts could not be read (not because the person
   * turned failover off): a failure stops the turn, but it is NOT reported as "failover is off".
   */
  unverified?: true;
}

export interface FailoverPolicyInput {
  /** `classifyModelFunding`'s key: `auto` | `evermind` | `plan` | `premium` | `byo:<vendor>`. */
  funding: string;
  routingMode?: string | null;
  /** The model the person specifically picked, when they did. */
  pickedModel?: string | null;
  /** The ids of the person's connected BYO models/accounts (the BYO pool). */
  byoAccounts?: readonly string[];
  settings: FailoverSettings;
}

const INTERNAL: FailoverPolicy = { mode: 'internal', candidates: [], notify: false };
const NONE: FailoverPolicy = { mode: 'none', candidates: [], notify: false };

const cleanIds = cleanFailoverModelIds;

/** Read the preference off whatever a host stored — anything unknown is the default (off, empty). */
export function parseFailoverSettings(input: unknown): FailoverSettings {
  const body = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const byoVendors = cleanByoVendors(body.byoVendors);
  return {
    ...(byoVendors.length ? { byoVendors } : {}),
    autoSelectOnFailover: body.autoSelectOnFailover === true,
    failoverModels: cleanIds(body.failoverModels).slice(0, MAX_FAILOVER_MODELS),
  };
}

export function resolveFailoverPolicy(input: FailoverPolicyInput): FailoverPolicy {
  const { settings } = input;
  // The connected accounts are the person's own pool, not their saved list: no list cap applies.
  const pool = cleanIds(input.byoAccounts ?? [], null, Number.POSITIVE_INFINITY);
  if (input.routingMode === 'byo_pool') {
    return pool.length > 1 && settings.autoSelectOnFailover ? { mode: 'auto-select', candidates: pool, notify: true } : NONE;
  }
  // Only a model the person's OWN account funds is theirs to fail over from; the platform's
  // funding classes (auto, plan, premium, evermind) are the gateway pool's.
  if (!input.pickedModel || !input.funding.startsWith('byo:')) return INTERNAL;
  const list = cleanIds(settings.failoverModels, input.pickedModel);
  return settings.autoSelectOnFailover && list.length > 0 ? { mode: 'auto-select', candidates: list, notify: true } : NONE;
}

/** The policy for a call, from the model surface the host already holds — funding comes from `classifyModelFunding`. */
export function failoverPolicyFor(input: {
  model?: string | null;
  routingMode?: string | null;
  surface: Parameters<typeof classifyModelFunding>[1];
  settings: FailoverSettings;
}): FailoverPolicy {
  const models = input.surface?.byo?.models ?? [];
  const vendors = input.routingMode === 'byo_pool' ? input.settings.byoVendors : undefined;
  const selected = vendors?.length ? orderedByo(models, vendors, (m) => m.vendor) : models;
  const policy = resolveFailoverPolicy({
    funding: classifyModelFunding(input.model, input.surface),
    routingMode: input.routingMode ?? null,
    pickedModel: input.model ?? null,
    byoAccounts: selected.map((m) => m.id).filter((id): id is string => typeof id === 'string'),
    settings: input.settings,
  });
  return vendors?.length ? { ...policy, byoVendors: input.settings.autoSelectOnFailover ? vendors : vendors.slice(0, 1) } : policy;
}

/**
 * The run's `pickFallbackModel` for a policy (`BrainRunRequest.pickFallbackModel`): the model to
 * try NEXT when the current one will not do the work. `internal` keeps the host's own
 * selector (`internalNext`, normally `nextFallbackModel`) unless the pick is strict; `auto-select`
 * walks the person's candidates; `none` returns undefined so the turn stops with the remedy.
 */
export function failoverPickFallback(
  policy: FailoverPolicy,
  opts: { strict?: boolean; internalNext: (tried: readonly string[]) => string | undefined },
): ((tried: readonly string[]) => string | undefined) | undefined {
  if (policy.mode === 'none') return undefined;
  if (policy.mode === 'internal') return opts.strict ? undefined : opts.internalNext;
  return (tried) => policy.candidates.find((candidate) => !tried.includes(candidate));
}

/**
 * The trace step for a model move the person is NOT told about (`notify: false`) — the label
 * the timeline and diagnostics already use for a model move (`loop.model_failover`).
 */
export function modelFailoverStep(event: Pick<ModelFallbackEvent, 'from' | 'to' | 'reason'>): RunNoteStep {
  const to = event.to ?? 'the gateway pool';
  return {
    label: 'loop.model_failover',
    args: { from: event.from, to, internal: true },
    result: `Model failover: ${event.from} failed (${event.reason}) - answered by ${to}.`,
  };
}

/** One diagnostics line: the policy in force and how many failovers the run took. */
export function describeFailoverPolicy(policy: FailoverPolicy | null | undefined, taken: number): string | null {
  if (!policy) return null;
  const detail = policy.mode === 'auto-select'
    ? `auto-select over ${policy.candidates.length} model(s): ${policy.candidates.join(', ')}; the person is told`
    : policy.mode === 'internal'
      ? 'internal (gateway pool); not shown to the person'
      : 'none - a failed turn stops with the remedy banner';
  return `${detail} · failovers taken: ${taken}`;
}
