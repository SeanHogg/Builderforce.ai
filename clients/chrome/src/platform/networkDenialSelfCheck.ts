/**
 * Rovr's PACKAGED network-denial self-check (gap ticket #6378): the shared
 * `checkNetworkDenial` bound to the extension's own guard.
 *
 * `deniedNetworkAcceptance.test.ts` proves the denial with a test-owned fetch
 * stub. That never runs in the shipped extension. This module is the
 * composition step: it runs AFTER `createRovrGuardedFetch` has installed the
 * guard and `policy.ready()` has resolved, so every probe it makes goes through
 * the REAL guarded fetchImpl the boot bound — not a freshly constructed guard,
 * not a captured global. Rovr does not override `globalThis.fetch`; the guard
 * is an injected `fetchImpl`, so the self-check takes it in.
 */
import { checkNetworkDenial, type NetworkDenialAccount, type NetworkDenialSelfCheckReport } from '@builderforce/local-first';
import { DEFAULT_BASE_URL } from '../config';
import type { RovrPlatformPolicy } from './policy';

/** The request-account counter the guard's `onRequest` callback increments. */
export type { NetworkDenialAccount } from '@builderforce/local-first';

/** A platform POST the shared route table classifies as `synchronize`
 *  (the local-first `HTTP_SYNC_PUSH_PATH`). */
export const SELF_CHECK_PUSH_URL = `${DEFAULT_BASE_URL}/api/sync/v1/push`;
export const SELF_CHECK_PROBE_URL = 'https://example.com/health';

/**
 * Run the self-check. It awaits `policy.ready()` first so the mode-derived snapshot
 * is in force — before it, a signed-in person would read as signed out.
 */
export async function runNetworkDenialSelfCheck(options: {
  /** The guarded fetch installed at boot — the real guarded path, not a fresh guard. */
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  /** The live platform policy; its snapshot is read synchronously after `ready()`. */
  policy: RovrPlatformPolicy;
  /** The request-account counter the boot's `onRequest` callback increments. */
  account: NetworkDenialAccount;
  pushUrl?: string;
  probeUrl?: string;
  log?: (line: string) => void;
}): Promise<NetworkDenialSelfCheckReport> {
  const { fetchImpl, policy, account } = options;
  const log = options.log ?? ((line: string) => console.warn(line));
  return checkNetworkDenial({
    label: 'Rovr network-denial self-check',
    pushUrl: options.pushUrl ?? SELF_CHECK_PUSH_URL,
    probeUrl: options.probeUrl ?? SELF_CHECK_PROBE_URL,
    ready: () => policy.ready(),
    permitted: () => (policy.allows('synchronize')
      ? `mode "${policy.inferenceMode().mode}" currently permits synchronize — nothing to deny`
      : null),
    push: (url, init) => fetchImpl(url, init),
    probe: (url) => fetchImpl(url),
    account: () => account,
    passReason: 'platform request refused before the network; guard let the non-platform probe through',
    log: (line) => log(line),
  });
}
