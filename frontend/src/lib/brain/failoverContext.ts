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
  type FailoverPolicy,
  type FailoverSettings,
} from '@seanhogg/builderforce-brain-embedded';
import { accountBrainPreferencesApi } from '@/lib/accountBrainPreferencesApi';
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
    // Signed out / guest: the preference is unreadable, so the default (off, empty) stands.
    accountBrainPreferencesApi.get().then(({ preferences }) => parseFailoverSettings(preferences)).catch(() => DEFAULT_FAILOVER_SETTINGS),
  ]).then(([surface, settings]) => (held ??= { surface, settings }));
  return pending;
}

/** The policy for one call — `createHostModelStream`'s `failoverPolicy`. */
export async function webFailoverPolicy(call: { model?: string; routingMode?: string }): Promise<FailoverPolicy> {
  const { surface, settings } = held ?? await readContext();
  return failoverPolicyFor({ model: call.model ?? null, routingMode: call.routingMode ?? null, surface, settings });
}
