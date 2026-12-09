/**
 * Platform-minted MACHINE accounts — identities that hold a real `users` row and a real
 * workspace membership so the ordinary session machinery applies to them, but that are
 * never a person: nobody can accept terms for them, they cost no seat, and they are not
 * a teammate, a recipient or "user behaviour".
 *
 * The one such account today is the per-tenant QA agent a self-test exploration signs
 * in as (AUTH-G025, `application/qa/qaAgentIdentity.ts`). THE predicate is
 * {@link isServiceAccount}; every exemption asks it rather than re-spelling the account
 * type or the seat kind.
 */

import { SEAT_KIND } from './SeatKind';

/** The `users.account_type` of the per-tenant QA agent identity. */
export const QA_AGENT_ACCOUNT_TYPE = 'qa_agent';

/**
 * Platform-minted machine addresses (the QA agent's, the canvas guest's) live on `.invalid`
 * (RFC 2606), which can never be mailed. Self-service registration refuses the whole TLD, so
 * nobody can claim a machine address before the platform mints it.
 */
export function isReservedMachineEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith('.invalid');
}

/** True for a platform service account, by its `users.account_type` or its `service` seat. */
export function isServiceAccount(input: { accountType?: string | null; seatKind?: string | null }): boolean {
  return input.accountType === QA_AGENT_ACCOUNT_TYPE || input.seatKind === SEAT_KIND.SERVICE;
}
