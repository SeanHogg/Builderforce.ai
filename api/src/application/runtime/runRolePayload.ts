/**
 * runRolePayload — the ROLE a run serves, read off its execution payload: who it ran AS, which
 * lane it serves and the participation instruction it was dispatched with.
 */
import { readPayload, trimmedString } from './runPayloadReaders';

/**
 * True when a run was dispatched to fulfil a specific ROLE on a lane — a reviewer asked
 * for a verdict, or a producer asked for this stage's deliverable.
 *
 * Such a run must NOT move the ticket's lane when it completes. It runs against an
 * already-open ticket to answer a question; the answer (a recorded sign-off) is what
 * advances the stage, and the run merely finishing is not the answer. Without this,
 * `RuntimeService.update` fell through to the ordinary COMPLETED→next-lane path and the
 * reviewer's own completion pushed the ticket onward regardless of its verdict —
 * measured on task 387: a `manager:signoff-request` run completed in 20 seconds and the
 * lane moved 1.5 seconds later.
 *
 * Shares this module with {@link parseActAsRole} because it is the same payload contract:
 * `reviewRole` (a judgement) or `actAsRole` (a production) both mark a role-attributed run.
 */
export function isRoleAttributedRun(payload: string | null | undefined): boolean {
  return parseActAsRole(payload) !== undefined;
}

/** The ROLE a run ran AS, off its payload — the reviewer round-trip stamps `reviewRole`,
 *  a role-attributed producer stamps `actAsRole`. Drives manifest attribution at finalize
 *  and the approvals→sign-off bridge (a human approving a role's gate records that role's
 *  sign-off). Undefined when the run carries no role stamp. */
export function parseActAsRole(payload: string | null | undefined): string | undefined {
  return readPayload(payload, (p) => trimmedString(typeof p.actAsRole === 'string' ? p.actAsRole : typeof p.reviewRole === 'string' ? p.reviewRole : undefined), undefined);
}

/** Reviewer-only role stamp. Unlike parseActAsRole this intentionally excludes
 * producers: producer evidence is auto-attested from delivered work, while a
 * reviewer must submit an explicit approve/changes-requested judgement. */
export function parseReviewRole(payload: string | null | undefined): string | undefined {
  return readPayload(payload, (p) => trimmedString(p.reviewRole), undefined);
}

/**
 * The LANE a role-attributed run serves, off its payload.
 *
 * A role run is dispatched against the accountability slot's OWN stage, which is not
 * always the ticket's current status: an outstanding pre-review slot is asked for while
 * the ticket already sits in `in_review`. Anything authorizing such a run has to measure
 * it against THIS lane, not against `tasks.status` — see `authorizeManagedTaskExecution`.
 */
export function parseLaneKey(payload: string | null | undefined): string | undefined {
  return readPayload(payload, (p) => trimmedString(p.laneKey), undefined);
}

/**
 * The role-participation instruction off a sign-off / producer dispatch payload.
 *
 * ── THE MEASURED FAILURE ─────────────────────────────────────────────────────
 * `buildSignoffRequestPayload` / `buildProducerRequestPayload` write a
 * `reviewInstruction` — the text that names the `builtin_kanban_signoff` tool and
 * tells the role to record its verdict — and NOTHING read it back. The field was
 * serialized into `executions.payload` and dropped on the floor, so the agent was
 * dispatched to review work it was never asked to sign off on.
 *
 * Measured on tenant 1 the day this was found: `builtin_kanban_signoff` invoked
 * **zero times, ever**; 912 reviewer slots stuck in `in_progress`; **0 of 2,263
 * reviewer slots ever completed**; all 327 ledger rows `autoAttested: true`, i.e.
 * every one written by the producer fallback in `attestRoleRun`, none by an agent.
 * Reviewer slots are deliberately never auto-credited (that would rubber-stamp a
 * review), so with the ask never delivered the sign-off gate could not be
 * satisfied by any number of runs — the tickets were unsatisfiable by
 * construction, which is what 2,351 completed runs against 0 finished tickets in
 * one day actually means.
 *
 * `attestRoleRun`'s header already documents two prior rounds of this same defect
 * (an HTTP route with no tool behind it; the catalog id instead of the advertised
 * tool name). Both were fixed in the INSTRUCTION. This is the third: the
 * instruction became correct and still never arrived.
 */
export function parseRoleInstruction(payload: string | null | undefined): string | null {
  return readPayload(payload, (p) => trimmedString(p.reviewInstruction) ?? null, null);
}
