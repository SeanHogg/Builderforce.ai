/**
 * The packaged network-denial self-check (G27) every host runs once at boot, through its REAL guarded fetch:
 *   1. a platform request the policy refuses never reaches the network;
 *   2. a non-platform request is not refused, so an over-reaching guard cannot fake a denial;
 *   3. the outcome is logged either way.
 * When the policy permits the platform there is nothing to deny: the check reports `skipped` with its reason.
 * The host supplies the policy reads, both transports, its request account and its log.
 */

import { PlatformAccessDenied } from './policy.js';

/** The host's request account, reduced to the two counters the check compares. */
export interface NetworkDenialAccount {
  attempted: number;
  blocked: number;
}

export interface NetworkDenialSelfCheckReport {
  /** True when the check ran against a live guard, or was skipped by policy. */
  readonly ran: boolean;
  /** True when the policy denied the platform and the guard enforced it. */
  readonly verified: boolean;
  /** True when the current policy permits the platform, so no denial was asserted. */
  readonly skipped: boolean;
  readonly reason: string;
  readonly attemptedDelta: number;
  readonly blockedDelta: number;
  readonly failures: readonly string[];
}

export type NetworkDenialOutcome = 'unresolved' | 'skipped' | 'pass' | 'fail';

export interface NetworkDenialSelfCheckHost {
  /** Names the host in every logged line ("Rovr network-denial self-check"). */
  label: string;
  pushUrl: string;
  probeUrl: string;
  /** Waits until the policy in force is the resolved one; absent when the host applies it synchronously. */
  ready?(): Promise<unknown>;
  /** Why the live policy permits `synchronize`, or null when it refuses it. */
  permitted(): string | null;
  /** The guarded fetch the refused platform request goes through. */
  push(url: string, init: { method: 'POST'; body: string }): Promise<unknown>;
  /** The host's non-platform fetch. */
  probe(url: string): Promise<unknown>;
  /** The guard's own refusal inside a probe error, when the host's transport wraps it. */
  causeOf?(error: unknown): unknown;
  /** The account right now, read once before and once after the probes. */
  account(): NetworkDenialAccount;
  passReason: string;
  log(line: string, outcome: NetworkDenialOutcome): void;
}

const NOTHING_SENT = { attemptedDelta: 0, blockedDelta: 0 };

/** Runs the check. Every outcome is a report, and every outcome is logged. */
export async function checkNetworkDenial(host: NetworkDenialSelfCheckHost): Promise<NetworkDenialSelfCheckReport> {
  try {
    await host.ready?.();
  } catch (error) {
    const reason = `policy never resolved: ${String(error)}`;
    host.log(`${host.label}: ${reason}`, 'unresolved');
    return { ran: false, verified: false, skipped: false, reason, ...NOTHING_SENT, failures: [reason] };
  }

  const permitted = host.permitted();
  if (permitted !== null) {
    host.log(`${host.label}: skipped (${permitted})`, 'skipped');
    return { ran: true, verified: false, skipped: true, reason: permitted, ...NOTHING_SENT, failures: [] };
  }

  const { attempted, blocked } = host.account();
  const failures: string[] = [];

  try {
    await host.push(host.pushUrl, { method: 'POST', body: '{}' });
    failures.push(`refused platform request to ${host.pushUrl} was not blocked`);
  } catch (error) {
    if (!(error instanceof PlatformAccessDenied)) {
      failures.push(`platform request failed with ${String(error)} instead of PlatformAccessDenied`);
    }
  }

  // The probe may fail for ordinary network reasons: only the guard's own refusal proves it over-reached.
  try {
    await host.probe(host.probeUrl);
  } catch (error) {
    const cause = host.causeOf ? host.causeOf(error) : error;
    if (cause instanceof PlatformAccessDenied) {
      failures.push(`non-platform probe ${host.probeUrl} was refused by the guard`);
    }
  }

  const after = host.account();
  const attemptedDelta = after.attempted - attempted;
  const blockedDelta = after.blocked - blocked;
  if (attemptedDelta !== 0) {
    failures.push(`${attemptedDelta} platform request(s) reached the network while refused`);
  }

  const verified = failures.length === 0;
  const reason = verified ? host.passReason : failures.join('; ');
  host.log(
    verified
      ? `${host.label}: PASS — refused platform requests never reached the network`
      : `${host.label}: FAIL — ${reason}`,
    verified ? 'pass' : 'fail',
  );
  return { ran: true, verified, skipped: false, reason, attemptedDelta, blockedDelta, failures };
}
