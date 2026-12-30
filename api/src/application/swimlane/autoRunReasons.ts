/**
 * The auto-run VOCABULARY: why a ticket did or did not start a run, and the sentence for each reason.
 *
 * A leaf on purpose. The evaluator (`evaluateAutoRun`), the dispatcher (`runtime/dispatchCloudRun`), its
 * refusal outcome and the skip ledger all speak it, and the evaluator reaches the dispatcher through the
 * lane requirement gate, so the words cannot live in either of them.
 */

/** Why a ticket will / will not auto-run on lane entry — the triage reason. */
export type AutoRunReason =
  | 'will_run'            // a configured/owner agent qualifies and the lane is auto-gated → autonomy fires
  | 'no_board'            // the project has no board (no lanes to resolve against)
  | 'no_lane'             // no swimlane matches the ticket's status key
  | 'terminal_lane'       // Done / terminal lane — finalized, never auto-run
  | 'human_gate'          // the lane gate is 'human' — waits for explicit approval / Run now
  | 'no_agent'            // no lane-staffed agent AND no owner agent — nothing to run as
  | 'managed_no_role'     // LIFECYCLE-MANAGED board: no role this stage authorizes resolves to an agent, and a managed run must be role-attributed
  | 'lane_unconfigured'   // LIFECYCLE-MANAGED board: this stage authorizes NO role at all — no requirement declared and no agent staffed, so there is nothing to bind rather than nothing bound
  | 'capability_mismatch' // every candidate agent lacks the lane's required capabilities
  | 'already_running'     // a live (pending/submitted/running/paused) run already exists on the ticket
  | 'same_lane_reentry'   // the run that just finished already SERVED this lane — the loop guard suppressed an immediate re-dispatch into it
  | 'run_cap_exhausted'   // the ticket's last N consecutive runs all failed OR finished having shipped nothing — autonomy stops re-dispatching (a human Run-now still overrides)
  | 'cloud_run_limit'     // the TENANT is over its monthly cloud-run allowance — NOT retryable, and a human Run-now does not override it either
  | 'tenant_token_limit'  // the WORKSPACE is out of token budget — pauses EVERY ticket it owns, not just this one
  | 'cooldown_active'     // the ticket's last run failed (or shipped nothing) too recently — backing off before the next autonomous attempt (a human Run-now still overrides)
  | 'not_executable'      // a system/coordination chore (e.g. an AI Manager run task) — never dispatched to an agent
  | 'pending_approval'    // an EXTERNAL feedback request — a human must accept it in triage before any agent may touch it
  | 'execution_disabled'  // a manager switched agent execution OFF for the WORKSPACE (or the deployment is stopped) — nothing runs, Run-now included, until it is re-enabled
  | 'lane_requirement_gate' // the lane's REQUIREMENT gate suppressed the normal agent — a required reviewer/producer round-trip is owed first
  | 'trigger_error';       // the lane-entry trigger THREW while dispatching (recorded as `auto_run_error`) — never returned by the evaluator, only read back from the ledger

/**
 * One English sentence per {@link AutoRunReason} — what a NON-UI caller should be
 * told about why the ticket is or isn't working right now.
 *
 * The board's triage chip renders localized copy from the `board.triage` catalog;
 * this is the machine-caller counterpart, used by the MCP task tools so an agent
 * that just assigned a ticket learns whether the assignment actually started a run.
 * Without it the Brain reassigned seven tickets to a coder, every dispatch was
 * declined for a real reason, and the tool results said only "here is the updated
 * row" — so the user was told work had started when nothing had.
 */
export const AUTO_RUN_REASON_TEXT: Record<AutoRunReason, string> = {
  will_run: 'A run was dispatched for this ticket.',
  no_board: 'No run: the project has no board, so there is no lane to resolve against.',
  no_lane: 'No run: no swimlane on the board matches this ticket\'s status key.',
  terminal_lane: 'No run: the ticket is in a terminal (Done) lane, which never auto-runs.',
  human_gate: 'No run: this lane is human-gated — a person must approve it or use Run now.',
  no_agent: 'No run: the lane has no staffed agent and the ticket owner is not eligible to execute this stage. Staff the lane, or dispatch explicitly with Run now.',
  managed_no_role: 'No run: this board is lifecycle-managed, so every run must be attributed to a role the stage authorizes — and no authorized role resolves to an agent here. The ticket\'s assignee is the Coordinator, never the executor, so assigning someone does NOT fix this: staff the lane, pin the role, or let the Coordinator resolve the stage\'s participant.',
  lane_unconfigured: 'No run: this board is lifecycle-managed and this stage authorizes NO role at all — it declares no required role and has no agent staffed to it, so there is nothing for a run to be attributed to. This is a lane that was never configured, not a role that failed to bind: declare a required role on the stage, staff an agent to it, or grant the manager `allowAutoStaffLanes` so it may pin one itself.',
  capability_mismatch: 'No run: every candidate agent lacks the capabilities this lane requires.',
  already_running: 'No new run: this ticket already has a live execution. If that run is PAUSED it is waiting on an answer to an agent question — it holds the ticket until answered (or until the 72-hour paused deadline releases it), so answering it is what unblocks the ticket.',
  same_lane_reentry: 'No new run: the run that just finished already served this lane, so the loop guard suppressed an immediate re-dispatch into the same lane. Nothing is executing right now.',
  run_cap_exhausted: 'No run: autonomy has stopped re-dispatching this ticket rather than burning the workspace\'s run budget on a loop — either its last consecutive runs each failed or finished without producing anything (no commit, no pull request, no lane move), or it has reached the ceiling on how many runs one ticket may ever be given, which catches a ticket being re-dispatched over and over even though each run SUCCEEDS. A human Run now overrides.',
  cloud_run_limit: 'No run: this workspace has used its monthly cloud-run allowance. Retrying will NOT clear this — upgrade the plan, or wait for the allowance to reset. On-prem and VS Code runs stay unlimited.',
  tenant_token_limit: 'No run: this workspace has used its token allowance, so autonomy is paused for EVERY ticket it owns — not just this one. It resumes on its own when the allowance resets, or immediately on an upgrade.',
  cooldown_active: 'No run yet: the ticket\'s last run failed or finished with nothing to show for it, so it is in its back-off window before the next autonomous attempt.',
  not_executable: 'No run: this is a system/coordination chore, never dispatched to an agent.',
  pending_approval: 'No run: this is an external feedback request awaiting human acceptance in triage.',
  execution_disabled: 'No cloud run: agent execution is switched off for this workspace, so no cloud or autonomous run starts — Run now included — until a manager re-enables it in Settings. Local sub-agents in an editor session are not affected.',
  lane_requirement_gate: 'No run by the lane\'s normal agent: this lane requires a role sign-off that is still outstanding, so the requirement gate dispatched that reviewer/producer instead and suppressed the normal agent until the review clears.',
  trigger_error: 'No run: the dispatch attempt itself failed with an error (recorded as auto_run_error on the ticket\'s timeline), so nothing was started. The error text is on the timeline; a transient fault clears on the next dispatch, a persistent one needs a person.',
};

/**
 * The reasons {@link evaluateTaskAutoRun} can itself return — i.e. the conditions the
 * LIVE gate actually looks at.
 *
 * WHY THE DISTINCTION MATTERS. A live re-evaluation supersedes a recorded skip only for
 * what it models. `evaluateTaskAutoRun` resolves the board, the lane, the lane's GATE
 * column, staffing/capability and the re-run backpressure — it does NOT model the lane
 * REQUIREMENT gate (`enforceLaneRequirements`, applied later by the trigger) or the
 * tenant cloud-run allowance (applied at dispatch). So it can answer `will_run` for a
 * ticket that the trigger will then decline for one of those.
 *
 * Consumers that reconcile a live verdict against a recorded one (the lifecycle ledger)
 * use this set to know which recorded reasons a live `will_run` genuinely refutes and
 * which it is simply blind to. Deriving that from one exported set keeps the knowledge
 * with the evaluator that owns it, rather than in a second hand-maintained list.
 */
export const EVALUATED_AUTO_RUN_REASONS: ReadonlySet<AutoRunReason> = new Set<AutoRunReason>([
  'will_run', 'no_board', 'no_lane', 'terminal_lane', 'human_gate', 'no_agent',
  'managed_no_role', 'lane_unconfigured', 'capability_mismatch', 'already_running', 'same_lane_reentry',
  'run_cap_exhausted', 'cooldown_active', 'not_executable', 'pending_approval', 'tenant_token_limit',
  'execution_disabled',
  // MODELLED SINCE 2026-08-19. The requirement gate used to run only AFTER this
  // evaluator, inside the trigger, so the shared verdict answered `will_run` for a
  // ticket the trigger would then decline — and all four read-only consumers (board
  // triage chip, `/autorun-diagnostics`, the lifecycle gate snapshot, MCP
  // `runNowCandidate`) overstated what would happen. The evaluator now probes the gate
  // read-only ({@link ./laneRequirementGate.enforceLaneRequirements} with `dryRun`), so
  // a live verdict genuinely refutes or confirms a recorded `lane_requirement_gate`.
  'lane_requirement_gate',
]);

/**
 * `will_run` in the EVALUATION tense — for callers that only ASK the gate.
 *
 * {@link AUTO_RUN_REASON_TEXT} is written for the MCP task tools, which evaluate and
 * then actually fire the trigger, so there `will_run` truthfully reports a dispatch
 * that happened. A READ-ONLY caller (the lifecycle ledger's gate snapshot, the triage
 * diagnostic) dispatches nothing — and printing "A run was dispatched for this ticket"
 * directly above `liveExecution: (none)` is exactly the self-contradiction that makes a
 * diagnostic report untrustworthy.
 *
 * Every OTHER reason is already tense-neutral ("No run: …"), so this is a single
 * documented substitution rather than a forked copy of the whole table.
 */
export const WILL_RUN_EVALUATION_TEXT =
  'Nothing is gating this ticket: the lane is auto-gated and an eligible agent is available, '
  + 'so autonomy would dispatch it on the next evaluation. If it has nonetheless been sitting, '
  + 'the cause is downstream of the gate — look at what the last completed run did (or did not) advance.';

/**
 * The reason sentence for a caller that EVALUATED the gate without dispatching.
 * See {@link WILL_RUN_EVALUATION_TEXT} for why `will_run` alone needs re-phrasing.
 */
export function autoRunReasonEvaluationText(reason: AutoRunReason): string {
  return reason === 'will_run' ? WILL_RUN_EVALUATION_TEXT : AUTO_RUN_REASON_TEXT[reason] ?? reason;
}
