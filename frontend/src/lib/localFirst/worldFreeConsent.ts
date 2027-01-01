import { getStoredTenantToken } from '../auth';
import { readLocal, writeLocal } from '../storage';
import { decodeTokenClaims } from '../tokenClaims';
import { readStoredInferenceMode, subscribeWebInferenceMode } from './webInferenceMode';
import { webInferencePolicyFor } from './webRequestGate';

export type WorldAutoPreference = 'device' | 'free';
export type WorldHandoffReason = 'device-unavailable' | 'workload' | 'local-failure';
const prefix = 'bf_world_auto_v1:';
const changes = new Set<() => void>();
const handoffs = new Set<(scope: string, reason: WorldHandoffReason) => void>();

/** Claims partition a browser preference. The gateway verifies identity and funding. */
export function worldConsentScope(projectId: number | null): string | null {
  if (projectId === null || !Number.isSafeInteger(projectId) || projectId <= 0) return null;
  const claims = decodeTokenClaims(getStoredTenantToken());
  if (!claims?.tid || !claims.sub || (claims.exp != null && claims.exp <= Date.now() / 1000)) return null;
  return prefix + JSON.stringify([claims.tid, claims.sub, projectId]);
}

export function worldAutoPreference(projectId: number | null): WorldAutoPreference | null {
  const scope = worldConsentScope(projectId);
  const saved = scope && readLocal(scope);
  return saved === 'free' || saved === 'device' ? saved : null;
}

export function worldFreeConsent(projectId: number | null): boolean {
  return readStoredInferenceMode() === 'hybrid' && worldAutoPreference(projectId) === 'free'
    && webInferencePolicyFor(true).snapshot.gatewayInference;
}

export function saveWorldAutoPreference(projectId: number, scope: string, choice: WorldAutoPreference): boolean {
  if (scope !== worldConsentScope(projectId) || readStoredInferenceMode() !== 'hybrid') return false;
  if (choice === 'free' && !webInferencePolicyFor(true).snapshot.gatewayInference) return false;
  if (!writeLocal(scope, choice)) return false;
  for (const notify of changes) notify();
  return true;
}

export function subscribeWorldAuto(notify: () => void): () => void {
  const stop = subscribeWebInferenceMode(notify);
  changes.add(notify);
  window.addEventListener('storage', notify);
  return () => {
    stop();
    changes.delete(notify);
    window.removeEventListener('storage', notify);
  };
}

export function subscribeWorldHandoff(listener: (scope: string, reason: WorldHandoffReason) => void): () => void {
  handoffs.add(listener);
  return () => { handoffs.delete(listener); };
}

export function reportWorldFreeHandoff(projectId: number, reason: WorldHandoffReason): void {
  const scope = worldConsentScope(projectId);
  if (scope) for (const listener of handoffs) listener(scope, reason);
}
