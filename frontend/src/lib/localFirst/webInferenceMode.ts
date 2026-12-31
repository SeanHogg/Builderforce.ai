/**
 * The web's persisted INFERENCE MODE — Local only · Hybrid · Specific — the one choice a
 * person sees (`@builderforce/local-first` derives the platform capabilities from it).
 *
 * Only an explicit choice is stored. The model picker defaults to Hybrid. The platform
 * request gate still requires a session or explicit guest opt-in for connected features.
 * Storage events mirror the choice across tabs.
 *
 * No `'use client'`: a plain module that guards on `window` through `../storage`.
 */
import { defaultInferenceMode, isInferenceMode, type InferenceMode } from '@builderforce/local-first';
import { getStoredTenantToken, getStoredWebToken } from '../auth';
import { readLocal, removeLocal, writeLocal } from '../storage';

export const WEB_INFERENCE_MODE_STORAGE_KEY = 'bf_inference_mode_v1';

/**
 * THE web's "signed in" — the ONE answer the mode's default (`platformPolicy`), the Brain
 * stream's no-model verdict (`lib/brain/localFirst`) and the composer's first-run question
 * (`useWebInferenceMode`) all read. Signed in = a web or tenant SESSION is stored.
 *
 * A guest's minted token is NOT a session (operator decision: Rovr and Studio are used
 * anonymously). An anonymous visitor sees Hybrid by default. Choosing Hybrid is their explicit
 * opt-in, and choosing it is what mints the guest allowance — so a mint can never move
 * a visitor onto Hybrid behind their back.
 *
 * Read live from storage, never cached: a sign-in or a sign-out in
 * this tab is seen by the very next read. Reads presence only — never a token's contents.
 */
export function webSignedIn(): boolean {
  return !!(getStoredWebToken() || getStoredTenantToken());
}

/** The stored explicit choice, or null when the person never chose (or it is unreadable). */
export function readStoredInferenceMode(): InferenceMode | null {
  const raw = readLocal(WEB_INFERENCE_MODE_STORAGE_KEY);
  return isInferenceMode(raw) ? raw : null;
}

/**
 * The mode for platform traffic. An anonymous visitor may use the Hybrid model picker before
 * choosing a mode. Guest billing, content transport and telemetry require an explicit opt-in.
 */
export function webPlatformMode(chosen = readStoredInferenceMode(), signedIn = webSignedIn()): InferenceMode {
  return chosen ?? (signedIn ? defaultInferenceMode({ signedIn }) : 'local-only');
}

export function writeStoredInferenceMode(mode: InferenceMode | null): void {
  if (mode === null) removeLocal(WEB_INFERENCE_MODE_STORAGE_KEY);
  else writeLocal(WEB_INFERENCE_MODE_STORAGE_KEY, mode);
}

const listeners = new Set<() => void>();

/** Called on any change to the mode or to what it derives from (sign-in, another tab). */
export function subscribeWebInferenceMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function notifyWebInferenceMode(): void {
  for (const listener of [...listeners]) listener();
}

/** The booted policy's re-apply (`platformPolicy`), or null before it boots. */
let applySessionChange: (() => void) | null = null;

/** The platform policy, once booted, is what a session change in this tab re-applies. */
export function bindWebSessionChange(apply: () => void): void {
  applySessionChange = apply;
}

/**
 * A session began or ended in THIS tab. The auth provider calls it on every page, so it is a plain call: importing the
 * policy there instead fetched a chunk after load, which fails on a page opened with no network. Before the policy
 * boots there is nothing to re-apply (its boot reads the live session), only listeners to tell.
 */
export function notifyWebSessionChanged(): void {
  if (applySessionChange) applySessionChange();
  else notifyWebInferenceMode();
}
