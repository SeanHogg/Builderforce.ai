/**
 * Writers claimed when a `spawn_agent` call is REQUESTED - before the approval prompt - so a reviewer asked in the same batch
 * waits for them even when it is approved first. ONE implementation both hosts bind (`spawnWriterClaims`, over this registry): the
 * host claims on `onRequested`, the call's own run TAKES the claim, a declined call ABANDONS it, and whatever the step's calls
 * left untaken is settled when the step ends (`settle`).
 *
 * A call is matched to its claim by the model's `tool_call` id - never by its arguments, which a gate or a directive may rewrite
 * between the request and the run. A caller with no id (a direct run, a test) falls back to the arguments: two identical calls
 * claim twice and take in order. A call that finds no claim claims for itself, exactly as before.
 */
import { requiredDelegationRole } from '@builderforce/agent-tools';
import { isWriterChild } from './childRoles';

/** The claims of one owner run: handles waiting for their call, in the order the calls were requested. */
export interface WriterClaims<H extends { done(): void }> {
  /** The call was requested: hold `handle` for it. `id`: the call's `tool_call` id. */
  request(args: unknown, handle: H, id?: string): void;
  /** The call runs: its claim, or undefined when it was never requested ahead. With an `id` only that call's claim matches. */
  take(args: unknown, id?: string): H | undefined;
  /** The call was declined (or dropped) before it ran: settle its claim. */
  abandon(args: unknown, id?: string): void;
  /** These calls are over: settle every claim of theirs that no running call took, and every claim made with no call id. */
  settle(ids: readonly string[]): void;
}

interface Claim<H> {
  id: string | undefined;
  argsKey: string;
  handle: H;
}

/** Where a call whose arguments cannot be keyed is reported (the host's own report port); a claim then falls back to its text form. */
export type ClaimKeyReport = (what: string, error: unknown) => void;

function callKeyOf(args: unknown, report: ClaimKeyReport | undefined): string {
  try {
    return JSON.stringify(args ?? {});
  } catch (error) {
    // A catch REPORTS: the claim falls back to the text form (identical calls still match in order), and the failure is not silent.
    report?.('a writer claim could not key its call arguments', error);
    return String(args);
  }
}

export function createWriterClaims<H extends { done(): void }>(report?: ClaimKeyReport): WriterClaims<H> {
  const callKey = (args: unknown): string => callKeyOf(args, report);
  let waiting: Array<Claim<H>> = [];
  const take = (args: unknown, id?: string): H | undefined => {
    const key = callKey(args);
    const index = waiting.findIndex((claim) => (id !== undefined ? claim.id === id : claim.argsKey === key));
    if (index < 0) return undefined;
    const [claim] = waiting.splice(index, 1);
    return claim?.handle;
  };
  return {
    request(args, handle, id) {
      waiting.push({ id, argsKey: callKey(args), handle });
    },
    take,
    abandon: (args, id) => take(args, id)?.done(),
    settle(ids) {
      const over = new Set(ids);
      const rest: Array<Claim<H>> = [];
      for (const claim of waiting) {
        // A claim with no call id (a direct run, a test) has no id to be matched by: the step ending settles it.
        if (claim.id === undefined || over.has(claim.id)) claim.handle.done();
        else rest.push(claim);
      }
      waiting = rest;
    },
  };
}

/**
 * Is this `spawn_agent` request a clone WRITER - an editing role with no named agent (a named agent is not known to be a clone
 * until it is resolved, so it registers when it starts)? The same answer on every host.
 */
export function claimsEarlyWriter(args: unknown): boolean {
  const record = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  const role = requiredDelegationRole(record.role);
  const named = typeof record.as_agent === 'string' ? record.as_agent.trim() : '';
  return !!role && !named && isWriterChild(role, false);
}
