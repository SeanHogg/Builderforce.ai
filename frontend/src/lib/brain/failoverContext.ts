// No `'use client'`: a plain module holding the page's one failover context, not a component.
/**
 * PRD 51 D3 on the web: who may answer when a picked model fails. The Brain stream
 * (`./localFirst`) is built once per page, before the person's preference or the model
 * surface is read, so it asks THIS module per call. The Brain panel publishes what it
 * already holds (`useBrainPanelModels`); a surface that never mounts the panel (the
 * canvas, on the same shared stream) is served by a one-time read of the SAME sources —
 * the module-cached model lists and the account preference. The policy itself is
 * brain-embedded's ONE resolver (`failoverPolicyFor`).
 */
import {
  DEFAULT_FAILOVER_SETTINGS,
  failoverPolicyFor,
  parseFailoverSettings,
  resolveFailoverPolicy,
  type FailoverPolicy,
  type FailoverSettings,
} from '@seanhogg/builderforce-brain-embedded';
import { accountBrainPreferencesApi } from '@/lib/accountBrainPreferencesApi';
import { recordedFailure } from '@/lib/reportError';
import { loadLlmModels } from '@/lib/useLlmModels';

type Surface = Parameters<typeof failoverPolicyFor>[0]['surface'];
interface Held { surface: Surface; settings: FailoverSettings }

let held: Held | null = null;
let pending: Promise<Held> | null = null;

/** Publish the person's preference and the model surface the picker already loaded. */
export function setWebFailoverContext(surface: Surface, settings: FailoverSettings): void {
  held = { surface, settings };
}

/** Test seam: forget what was published or read. */
export function resetWebFailoverContext(): void {
  held = null;
  pending = null;
}

function readContext(): Promise<Held> {
  pending ??= Promise.all([
    loadLlmModels().then((lists) => lists.fundingSurface as Surface),
    // Signed out / guest: the preference is unreadable, so the default (off, empty) stands - and the reason is recorded.
    // The default serves THIS call only: nothing is cached (see below), so the NEXT call reads the preference again.
    accountBrainPreferencesApi.get().then(({ preferences }) => ({ settings: parseFailoverSettings(preferences), read: true })).catch((error: unknown) => ({
      settings: recordedFailure('Reading the failover preference', DEFAULT_FAILOVER_SETTINGS)(error) ?? DEFAULT_FAILOVER_SETTINGS,
      read: false,
    })),
  ]).then(([surface, { settings, read }]) => {
    if (read) return (held ??= { surface, settings });
    // A failed preference read is not cached for the page's lifetime: forget it so the next call reads again.
    pending = null;
    return { surface, settings };
  })
    // A failed read must not be cached forever: forget it so the NEXT call reads again.
    .catch((error: unknown) => { pending = null; throw error; });
  return pending;
}

/**
 * The policy for one call — `createHostModelStream`'s `failoverPolicy`. When the model surface cannot be read, an unpinned Auto call is
 * served by the platform's own (internal / none-for-BYO-pool) policy, while a specifically picked model stops (`none`: its funding is
 * unknown, so it may be the person's own); the failure is recorded and the next call tries the read again.
 */
export async function webFailoverPolicy(call: { model?: string; routingMode?: string }): Promise<FailoverPolicy> {
  try {
    const { surface, settings } = held ?? await readContext();
    return failoverPolicyFor({ model: call.model ?? null, routingMode: call.routingMode ?? null, surface, settings });
  } catch (error) {
    recordedFailure('Reading the model surface for failover', undefined)(error);
    // A SPECIFIC pick with unknown funding may be the person's own account: it must never fail over silently,
    // so it stops with the remedy banner. Only an unpinned Auto turn keeps the platform's own (internal) default.
    // `unverified`: the stop is real, but the banner must not claim failover is off (it was never read).
    if (call.model) return { mode: 'none', candidates: [], notify: false, unverified: true };
    return resolveFailoverPolicy({ funding: 'auto', routingMode: call.routingMode ?? null, settings: DEFAULT_FAILOVER_SETTINGS });
  }
}
