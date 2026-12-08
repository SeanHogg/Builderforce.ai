/**
 * mergeGrants — a person's "merge into main" grant for ONE cloud run (PRD 48 §4.6).
 *
 * A security fix or a high-priority feature must not wait for the manager. A PERSON with the
 * in-product merge role ({@link PR_MERGE_MIN_ROLE}) may grant, from the web app's run control,
 * that the run's pull request merges into the base branch once its checks pass. The grant is a
 * PRE-APPROVED HUMAN MERGE: it applies exactly the in-product Merge button's checks
 * (`humanMergeGate`) plus green CI, and overrides the project's merge settings as that button does.
 *
 *   - WHO / WHERE: `mergeGrantAuthority` — only a person from the web UI, a CLOUD run on a
 *     single-repo ticket; re-checked at merge time (`granter_revoked`).
 *   - WHAT: `mergeGrantBinding` — the PR this execution opened, pinned to the LAST COMMIT THE RUN
 *     ITSELF PUSHED, proven by the SHA its provider returned, never by a commit message.
 *   - VOID / ONCE: `mergeGrantStore` — voids, and the atomic claim / release the sweep merges under.
 *   - SWEEP housekeeping: `mergeGrantSettlement` (expiry, PRs no longer open, stuck claims).
 *   - Ship policy: `mergeGrantShipPolicy`; reads for the run view and queues: `mergeGrantView`.
 *
 * This module is the stable public path: it only re-exports the above.
 */
export {
  MERGE_GRANT_HELD_ACTION, MERGE_GRANT_REASON_MAX, MERGE_GRANT_TTL_MS,
  loadMergeGrant, recordMergeGrant, voidMergeGrant, voidUnboundGrantOnTerminal,
  claimMergeGrant, releaseMergeGrant, setMergeGrantHold, touchMergeGrant,
} from './mergeGrantStore';
export type { MergeGrantHoldCode } from './mergeGrantStore';
export { mergeGrantRefusal, mergeGrantDispatchRefusal, granterStillAuthorized } from './mergeGrantAuthority';
export { recordedRunCommits, bindGrantToThisRunsPr } from './mergeGrantBinding';
export {
  MERGE_GRANT_STUCK_CLAIM_MS, expireMergeGrants, settleGrantsWithoutOpenPr, reconcileStuckMergeClaims,
} from './mergeGrantSettlement';
export { grantedShipPolicy, cloudRunShipPolicy } from './mergeGrantShipPolicy';
export { taskHasBoundMergeGrant, prsBoundToLiveGrants, mergeGrantView } from './mergeGrantView';
export type { MergeGrantView } from './mergeGrantView';
