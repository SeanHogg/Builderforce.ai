/**
 * Where each SITE is in its run, by site id (the Builder object's node id).
 *
 * Several websites in one project are separate sites, each with its own Play/Stop, so run
 * state is never "the preview": a workspace reports its own phase here under its own id, and
 * whatever draws that site (the object panel's Play/Stop, the running badge on its place in the
 * world) reads it back by the same id. A site that is not mounted has no entry — collapsed
 * means not running — and a site's entry is withdrawn when its workspace lets go.
 *
 * A tiny external store rather than a provider: the badge on a card and the panel header are
 * far apart in the tree and neither owns the run.
 *
 * No 'use client' directive: a plain module imported from client boundaries.
 */
import { useSyncExternalStore } from 'react';

/** Structurally `RunPhase` of the workspace's run pipeline (`lib/` does not import from `components/`). */
export type SiteRunPhase = 'idle' | 'starting' | 'live' | 'failed' | 'blocked';

const phases = new Map<string, SiteRunPhase>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** A site's workspace reports its phase. `idle` withdraws the entry: nothing is running. */
export function reportSiteRun(siteId: string, phase: SiteRunPhase): void {
  const current = phases.get(siteId) ?? 'idle';
  if (current === phase) return;
  if (phase === 'idle') phases.delete(siteId);
  else phases.set(siteId, phase);
  emit();
}

/** A site's workspace is gone: forget it. */
export function clearSiteRun(siteId: string): void {
  if (!phases.delete(siteId)) return;
  emit();
}

export function siteRunPhase(siteId: string): SiteRunPhase {
  return phases.get(siteId) ?? 'idle';
}

/** Whether a phase means the site is up (or coming up) — what Stop applies to. */
export function siteRunIsActive(phase: SiteRunPhase): boolean {
  return phase === 'live' || phase === 'starting';
}

/** Whether a site other than `siteId` is up or coming up. */
export function anotherSiteRuns(siteId?: string): boolean {
  return [...phases].some(([id, phase]) => id !== siteId && siteRunIsActive(phase));
}

/** Hear any site's phase change. */
export function subscribeSiteRuns(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** One site's phase; re-renders only when THAT site's phase changes (a primitive snapshot). */
export function useSiteRunPhase(siteId: string): SiteRunPhase {
  return useSyncExternalStore(subscribeSiteRuns, () => siteRunPhase(siteId), () => 'idle');
}

/** Test seam: forget every site. */
export function resetSiteRuns(): void {
  phases.clear();
  emit();
}
