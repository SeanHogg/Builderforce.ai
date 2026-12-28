/**
 * managerPolicy — resolve the EFFECTIVE manager policy for a project.
 *
 * THREE TIERS, ONE PURE FOLD (migration 0363):
 *
 *   hardcoded default  ←  tenant_manager_defaults row  ←  project_manager_configs row
 *
 * The manager runs for every project by default (the tenant-wide system service).
 * A workspace can then state its own posture once (`tenant_manager_defaults`) instead
 * of repeating it per project, and a `project_manager_configs` row refines that for one
 * project: naming a manager (an AI agent or a human), pausing the manager, or tuning
 * what it may do (assign work, backfill value, re-rank) and how much PR authority it
 * has. Each tier overrides ONLY the fields it actually sets — a null/undefined column
 * means "this tier has no opinion", which is why every `tenant_manager_defaults` column
 * is nullable.
 *
 * PRECEDENCE IS NOT UNIFORMLY "LAST TIER WINS". Three fields are authority gates, and
 * for those the MOST RESTRICTIVE opinion across the tiers wins:
 *
 *   • `enabled`                  — an explicit tenant `false` is a KILL-SWITCH; a project
 *                                  row cannot re-enable the manager. It has to work this
 *                                  way: `project_manager_configs.enabled` is NOT NULL
 *                                  DEFAULT true, so every pre-existing project row
 *                                  "sets" it, and last-tier-wins would let those rows
 *                                  silently defeat the workspace switch entirely.
 *   • `allowAutoMerge`           — an explicit tenant `false` is a CEILING: no project may
 *                                  grant itself merge rights the workspace withheld.
 *   • `allowUnattendedCeremonies`— a CEILING (0364): no project may let the manager run a
 *                                  standup without its people if the workspace said no.
 *   • `allowAgentReassignment`   — a CEILING (0364): likewise for moving an absent
 *                                  human's work onto an agent.
 *   • `requireSignoffToComplete` — an explicit tenant `true` is a FLOOR: a project cannot
 *                                  opt out of a workspace-mandated review gate.
 *
 * The two ceremony GUARDRAIL NUMBERS (0364) resolve most-restrictive-wins as well, which
 * for a number means the safest value rather than the last one: `agentReassignIdleHours`
 * takes the LARGEST opinion (a project may demand more patience than the workspace, never
 * less) and `agentReassignMaxPerSession` the SMALLEST (tighter, never looser). Treating
 * them as plain overrides would let a project restore exactly the autonomy the guardrail
 * exists to withhold.
 *
 * Everything else (`prMergePolicy`, `autoAssign`, `autoBusinessValue`, `autoPrioritize`,
 * `managerType`, `managerRef`, `shipMode`) is a plain override where the project tier wins — those
 * are tuning knobs, not permissions, so local judgement should beat a global preference.
 *
 * The fold is pure and total: every caller (the cron sweep, the run-now endpoint, the
 * MCP tool, the settings surface) resolves through the SAME function, so the backend and
 * the UI can never disagree about what the manager is allowed to do.
 */

import { isShipMode, type ShipMode } from '@builderforce/agent-tools/run-guards';
import { normalizeManagerType, DEFAULT_MANAGER_TYPE } from './managerTypes';

/** PR authority tiers (see migration 0265). */
export type PrMergePolicy = 'immediate' | 'on_green' | 'queue';

/** Who fills the manager role for a project. */
export type ManagerKind = 'agent' | 'human' | 'system';

/**
 * ONE TIER's contribution to the policy — a partial set of opinions.
 *
 * `undefined` OR `null` both mean "this tier does not express an opinion about this
 * field", so the resolver looks at the tier below it. That equivalence is what lets the
 * all-nullable `tenant_manager_defaults` row and the mostly-NOT-NULL
 * `project_manager_configs` row feed the SAME fold without either shape needing a
 * bespoke code path — `ManagerConfigRow` is structurally assignable to this.
 */
export interface ManagerPolicyOverride {
  managerRef?: string | null;
  enabled?: boolean | null;
  prMergePolicy?: string | null;
  autoAssign?: boolean | null;
  autoBusinessValue?: boolean | null;
  autoPrioritize?: boolean | null;
  autoSchedule?: boolean | null;
  managerType?: string | null;
  requireSignoffToComplete?: boolean | null;
  allowAutoMerge?: boolean | null;
  allowUnattendedCeremonies?: boolean | null;
  allowAgentReassignment?: boolean | null;
  agentReassignIdleHours?: number | null;
  agentReassignMaxPerSession?: number | null;
  allowAutoStaffLanes?: boolean | null;
  /** WORKSPACE-ONLY (1153) — a project tier that carries it is ignored by the fold. */
  managerMayCloseReviewedTickets?: boolean | null;
  /** PROJECT-ONLY (1177) — there is no workspace tier for it; see the effective field. */
  coordinationRequiresManager?: boolean | null;
  /** PROJECT-ONLY (1312) — PRD 23 canary mode; see the effective field. */
  canary?: boolean | null;
  /** PRD 48 (1356) — a plain override at both tiers; see the effective field. */
  shipMode?: string | null;
}

/** The persisted config shape (a `project_manager_configs` row projection). */
export interface ManagerConfigRow {
  managerRef: string | null;
  enabled: boolean;
  prMergePolicy: string;
  autoAssign: boolean;
  autoBusinessValue: boolean;
  autoPrioritize: boolean;
  /** Manager scheduling authority (0364). Optional so a row projected before the
   *  migration lands still type-checks (folded to the default by the resolver). */
  autoSchedule?: boolean;
  /** The manager's domain type (see managerTypes.ts). Defaults to 'general'. */
  managerType: string;
  /** Gate autonomous completion/merge on unanimous role sign-off (0362). Optional so a
   *  row projected before the migration lands still type-checks (folded to the safe
   *  default by {@link resolveEffectiveManagerPolicy}). */
  requireSignoffToComplete?: boolean;
  /** Grant of autonomous merge authority for THIS project (0363). Nullable in the DB on
   *  purpose: null = "inherit the workspace tier" (which itself falls back to the
   *  hardcoded `false`), so a project that has never had an opinion is not pinned to one. */
  allowAutoMerge?: boolean | null;
  /** Ceremony autonomy for THIS project (0364) — all nullable, all meaning "inherit". */
  allowUnattendedCeremonies?: boolean | null;
  allowAgentReassignment?: boolean | null;
  agentReassignIdleHours?: number | null;
  agentReassignMaxPerSession?: number | null;
  allowAutoStaffLanes?: boolean | null;
  /** Does coordinating a ticket on THIS project need the manager role (1177)? NOT NULL
   *  DEFAULT false in the DB, like `requireSignoffToComplete`. Optional here so a row
   *  projected before the migration lands still type-checks (folded to `false`). */
  coordinationRequiresManager?: boolean;
  /** Canary mode (1312) — NOT NULL DEFAULT false. Optional here for pre-migration projections. */
  canary?: boolean;
  /** Ship mode for local runs (PRD 48, 1356). Nullable = inherit the workspace tier. Optional
   *  here so a row projected before the migration lands still type-checks. */
  shipMode?: string | null;
}

/**
 * The workspace tier — a `tenant_manager_defaults` row projection (0363). Every field is
 * nullable because NULL is the meaningful "no workspace opinion" state; the row exists
 * only to carry the opinions an operator actually expressed.
 */
export interface TenantManagerDefaultsRow {
  enabled: boolean | null;
  prMergePolicy: string | null;
  autoAssign: boolean | null;
  autoBusinessValue: boolean | null;
  autoPrioritize: boolean | null;
  autoSchedule: boolean | null;
  requireSignoffToComplete: boolean | null;
  allowAutoMerge: boolean | null;
  allowUnattendedCeremonies: boolean | null;
  allowAgentReassignment: boolean | null;
  agentReassignIdleHours: number | null;
  agentReassignMaxPerSession: number | null;
  allowAutoStaffLanes: boolean | null;
  /** May the manager review and close a ticket through a human-gated review lane (1153)?
   *  Workspace-only: an account-admin decision, never a per-project one. */
  managerMayCloseReviewedTickets: boolean | null;
  /** Workspace default ship mode for local runs (PRD 48, 1356). NULL = no workspace opinion. */
  shipMode: string | null;
}

/** Which tier the effective {@link EffectiveManagerPolicy.shipMode} came from. */
export type ShipModeSource = 'project' | 'workspace' | 'default';

export interface EffectiveManagerPolicy {
  /** Whether the manager acts on this project at all. */
  enabled: boolean;
  /** Assignee-encoded designated manager, or null for the system service. */
  managerRef: string | null;
  /** Derived from managerRef — 'system' when none is named. */
  managerKind: ManagerKind;
  prMergePolicy: PrMergePolicy;
  autoAssign: boolean;
  autoBusinessValue: boolean;
  autoPrioritize: boolean;
  /**
   * May the manager place unscheduled tickets on the TIMELINE (0364) — write start/due
   * windows in rank order, honouring the `task_dependencies` DAG?
   *
   * Deliberately separate from {@link autoPrioritize}: ranking answers "what first",
   * scheduling answers "WHEN". Nothing used to answer the second question at all, so
   * the manager's own urgency term (`prioritize.urgencyScore`) scored a due-date column
   * that was null on every ticket in the system.
   *
   * A tuning knob, not a permission — the project tier wins. It only ever fills a
   * ticket that has NEITHER date; a human-set date is never overwritten.
   */
  autoSchedule: boolean;
  /** The manager's domain type id: a built-in ('general' | 'delivery' | 'qa' |
   *  'service_desk' | 'devops') or a `role:<key>` custom-role type. */
  managerType: string;
  /**
   * Self-governance precondition (migration 0362), OPT-IN since 0380.
   *
   * When true, the manager may complete a ticket and merge its PR autonomously ONLY once
   * every REQUIRED participation slot has signed off. A ticket with no required slots
   * never qualifies (see `signoffGate.ts`, which fails closed on an empty manifest), so
   * "nobody reviewed it" can never read as "everybody approved it".
   *
   * When false — the default — completion rests on the deliverable and build checks alone,
   * and NOTHING in the platform holds a ticket for a verdict: not the conduct step, not
   * the merge, and not stall triage, which otherwise re-asks a stage's owed roles on every
   * lane. All three consult this through `resolveRequiredSignoffGate`, which is why the
   * setting means the same thing everywhere.
   *
   * Still an OBLIGATION in the fold: an explicit `true` at either tier is a floor, so a
   * workspace that mandates review cannot be opted out of by one project.
   */
  requireSignoffToComplete: boolean;
  /**
   * MERGE AUTHORITY — may the manager merge a PR unattended at all (migration 0363)?
   *
   * Deliberately SEPARATE from {@link prMergePolicy}, which only answers HOW a permitted
   * merge happens (right away vs. once CI is green vs. hold in a queue). Before 0363 the
   * two were conflated: merge authority was inferred from `prMergePolicy !== 'queue'`, so
   * the default-configured manager squash-merged into a default branch with nobody
   * having granted it that. Writing to someone else's main branch is the most
   * consequential thing the manager does, so it is now false unless a tier says
   * otherwise, and the grant is visible in the config that made it.
   *
   * Enforced in `ManagerService.coordinatePullRequests` alongside — not instead of —
   * {@link requireSignoffToComplete}: BOTH must pass before a merge. When this is false
   * an otherwise-ready PR is journalled to `manager_actions` as 'merge_blocked' so
   * withheld authority is visible on the surface rather than a silent skip.
   */
  allowAutoMerge: boolean;

  /**
   * MAY A CEREMONY BE CONDUCTED WITHOUT ITS HUMANS (migration 0364)?
   *
   * A scheduled standup opens whether or not anyone shows up — that part is just a
   * calendar. This decides what happens NEXT when the room stays empty:
   *
   *   • false (the default) — the session is concluded as `abandoned` with
   *     close_reason 'no_humans'. Nothing is reassigned and no agent work is
   *     dispatched on its behalf. The ceremony is still RECORDED, so the history
   *     shows a standup nobody attended — which is the signal a team actually needs.
   *   • true — the manager conducts it solo: resolves attendance, applies the
   *     reassignment rules below, dispatches agent-owned work, and closes it with
   *     close_reason 'unattended'.
   *
   * Not granted by default for the same reason as {@link allowAutoMerge}: business
   * transacted in a room containing none of the people it concerns is authority a
   * workspace hands over on purpose or not at all.
   */
  allowUnattendedCeremonies: boolean;

  /**
   * MAY A CEREMONY MOVE A HUMAN'S TICKET ONTO AN AGENT (migration 0364)?
   *
   * Missing a standup is normal and is never, on its own, sufficient — see
   * `ceremonyAttendance.selectReassignments`, which additionally requires the ticket
   * to have sat untouched past {@link agentReassignIdleHours} and caps the whole
   * thing at {@link agentReassignMaxPerSession}. False (the default) means an absent
   * owner keeps their work however stale it is.
   */
  allowAgentReassignment: boolean;

  /**
   * THE CONDITION on {@link allowAgentReassignment}: how many hours a ticket must have
   * sat untouched before an absent owner's claim on it lapses. Folded
   * most-restrictive-wins — the LARGEST opinion across the tiers.
   */
  agentReassignIdleHours: number;

  /** Hard bound on reassignments ONE ceremony may make. Folded most-restrictive-wins —
   *  the SMALLEST opinion across the tiers. */
  agentReassignMaxPerSession: number;

  /**
   * MAY THE MANAGER STAFF A LANE NOBODY CONFIGURED (migration 0386)?
   *
   * A lane with no required role AND no staffed agent authorises nothing, so on a
   * lifecycle-managed board no run in it can ever be role-attributed. The board-staffing
   * sweep reports such a lane (`lane_unstaffed`) but cannot fix it: its remedy is keyed on
   * a role KEY, and a lane authorising nothing has no key to name.
   *
   * When true, the sweep pins a capable roster agent to the lane, which is what makes its
   * tickets dispatchable. NOT granted by default, and for the same reason as
   * {@link allowAutoMerge}: measured on project 11, turning this on would have converted a
   * 299-ticket `backlog` intake pile into auto-dispatching work in one pass. Whether an
   * intake lane is *meant* to auto-start is a decision about how a team works, so the
   * platform asks rather than assumes.
   *
   * A grant, folded most-restrictive-wins: an explicit workspace `false` is a ceiling.
   */
  allowAutoStaffLanes: boolean;

  /**
   * MAY THE AUTONOMOUS MANAGER REVIEW AND CLOSE A TICKET (migration 1153)?
   *
   * A board's review lane (`in_review`) can be gated `human`, which means "a person
   * approves every ticket here". The manager's stall triage escalates such tickets BY
   * DESIGN — it must not override a gate a human configured. Operator decision
   * 2026-09-12: whether the manager may nonetheless perform the review and move the
   * ticket through that gate to Done is an ACCOUNT-ADMIN setting, per workspace.
   *
   *   • false (the default) — a human-gated review lane holds: the manager's review stage
   *     evaluates the ticket and says it is ready, but a person closes it.
   *   • true — the manager's review stage (the CONDUCT step's readiness verdict:
   *     deliverable, build, sign-off) is the review, and a passing ticket is closed under
   *     this setting's authority, recorded on the ticket's ledger and audit trail.
   *
   * WORKSPACE-ONLY. It is not a project tuning knob and not a per-project grant: the
   * operator named the account admin as the one who decides it, so the fold reads it from
   * the workspace tier alone and a project row can neither grant nor withhold it. The
   * read-side policy lives in `reviewGateAuthority.ts`.
   */
  managerMayCloseReviewedTickets: boolean;

  /**
   * DOES COORDINATING A TICKET NEED THE MANAGER ROLE (migration 1177)?
   *
   * Coordination is the ticket-level staffing work: `kanban.coordinate`,
   * `assess_resource`, `assign_participant`, `remove_participant`,
   * `materialize_work_items`. Those five routes used to demand MANAGER outright, which
   * made them unreachable for the ordinary case they exist to serve — a developer, or an
   * agent acting for one, staffing the ticket it is about to work on. Operator decision:
   * agent-driven coordination is DEVELOPER-tier by default.
   *
   *   • false (the default) — any caller at developer or above may coordinate. Who did it
   *     is still recorded: the activity rows carry `authority: 'open'`.
   *   • true — a project that wants staffing decisions concentrated in its manager opts
   *     IN, and the five routes refuse below MANAGER with a remedy naming this setting.
   *
   * PROJECT-ONLY, and deliberately so: it describes how ONE board is run, not a
   * workspace's posture, so `tenant_manager_defaults` has no column for it and the fold
   * never consults the workspace tier. A tuning knob rather than an authority gate —
   * below DEVELOPER nothing here admits anyone (see `application/kanban/coordinationGate`),
   * so a project turning it on tightens its own board and can grant nothing.
   */
  coordinationRequiresManager: boolean;
  /**
   * CANARY MODE (1312, PRD 23 §5.6/§7). While on, this project's automatic PR merge and
   * automatic ticket/PR closure are DISABLED; the sweeps log what they would have merged
   * or closed (`application/manager/managerCanary.ts`) so one lifecycle can be proved
   * (dispatch -> signoff -> acceptance) without merging. PROJECT-ONLY and default off:
   * an operator-enabled rollout mode, not a workspace posture.
   */
  canary: boolean;
  /**
   * SHIP MODE (PRD 48, migration 1356) — what a LOCAL (VS Code) run does with finished
   * work: `leave_uncommitted` | `commit` | `commit_push` | `pull_request`. The person's
   * standing rule, so the run never stops to ask "should I commit / push?".
   *
   * A plain override (project beats workspace beats the built-in `commit`): a tuning knob
   * about how one team ships, not a permission — `allowAutoMerge` stays the authority
   * gate on the base branch. Cloud runs ignore it: they always open a pull request, and
   * the PR merge sweep merges by the fields above (`shipPolicyOf.ts`).
   */
  shipMode: ShipMode;
  /** Which tier set {@link shipMode} — `default` when nobody has (the run's final report
   *  then says the project's ship policy is unset). */
  shipModeSource: ShipModeSource;
}

/**
 * The hardcoded floor of the three-tier fold — what the manager does for a project with
 * no workspace defaults row AND no project config row. Both tiers above it override only
 * the fields they set, so this is also the value any field falls back to when nobody has
 * an opinion about it.
 */
export const DEFAULT_MANAGER_POLICY: EffectiveManagerPolicy = {
  enabled: true,
  managerRef: null,
  managerKind: 'system',
  prMergePolicy: 'immediate',
  autoAssign: true,
  autoBusinessValue: true,
  autoPrioritize: true,
  // On by default (0364): placing already-owned work on a timeline is reversible, writes
  // only to tickets with NO dates, and without it every dated surface stays empty.
  autoSchedule: true,
  managerType: DEFAULT_MANAGER_TYPE,
  // OFF by default (0380). 0362 introduced this as a default-ON safety gate and the
  // measurement is in: a required-sign-off manifest that nothing reliably satisfies does
  // not produce reviewed work, it produces a stalled board — 265 of 679 tickets on the
  // reference project sat `awaiting_signoff`, the oldest for 48 days, while the manager
  // spent its whole per-pass dispatch budget re-asking. Sign-off is a real quality
  // practice and stays available, but it is now something a project OPTS IN to (the
  // `requireSignoffToComplete` toggle on the Manager policy panel), because a review gate
  // that no project chose is indistinguishable from a deadlock.
  requireSignoffToComplete: false,
  // NOT granted by default (0363). Grooming, ranking and assignment are reversible;
  // merging into a default branch is not. Authority must be handed over on purpose.
  allowAutoMerge: false,
  // NOT granted by default (0364). An empty standup is recorded, never acted on.
  allowUnattendedCeremonies: false,
  // NOT granted by default (0364). An absent owner keeps their work.
  allowAgentReassignment: false,
  // Two full working days of silence before an absent owner's claim can lapse — long
  // enough that a normal absence (a day off, one missed standup) never reaches it.
  agentReassignIdleHours: 48,
  // A standup that quietly re-homed a whole sprint would be indistinguishable from a bug.
  agentReassignMaxPerSession: 3,
  // NOT granted by default (0386). Staffing an unconfigured lane starts everything sitting
  // in it, and an intake lane is unconfigured on purpose about as often as it is by
  // accident — the platform cannot tell which, so it asks.
  allowAutoStaffLanes: false,
  // ON by default (operator decision 2026-09-12, reversing 1153's first default): the
  // manager's review verdict closes a ticket on a human-gated review lane unless the
  // account admin turns it OFF, in which case a person signs every ticket there.
  managerMayCloseReviewedTickets: true,
  // OFF by default (1177). Staffing the ticket you are about to work on is developer-tier
  // work; demanding MANAGER for it made the coordination tools answer the workspace's own
  // owner "403 manager role required" whenever the caller resolved below that. A project
  // that wants the gate turns it on.
  coordinationRequiresManager: false,
  // OFF by default (1312): canary is something an operator enables for a rollout.
  canary: false,
  // PRD 48: with no setting a local run commits locally — reversible, never leaves the
  // machine — and never asks.
  shipMode: 'commit',
  shipModeSource: 'default',
};

/**
 * WHETHER THIS PROJECT IS MANAGED AT ALL — the opt-in gate, and the one definition of it.
 *
 * ── WHY A PROJECT ROW IS REQUIRED, NOT JUST AN "ENABLED" POLICY ──────────────────
 * `DEFAULT_MANAGER_POLICY.enabled` is `true`, and `resolveEffectiveManagerPolicy(null)`
 * returns that default — so a project that had never heard of the manager still resolved
 * to "enabled". The sweep matched on `hasWork OR hasConfig`, which means the real rule was
 * **any project with a board and an open ticket gets an AI manager**, whether or not
 * anyone asked for one. That is opt-OUT, and it is the wrong default for a thing that
 * ranks, assigns, reopens tickets, dispatches billable runs and merges pull requests.
 *
 * The row is the opt-in. It only ever comes into existence through `upsertManagerConfig`,
 * i.e. a deliberate write from the Manager settings surface, so "has a row" means "a human
 * turned this on for this project". The workspace tier still shapes HOW a managed project
 * is managed; it does not decide WHETHER an unconfigured project is managed, because a
 * workspace default is a statement about the projects you opted in, not a licence over the
 * ones you did not.
 *
 * ── AND WHY IT MUST BE ONE FUNCTION ──────────────────────────────────────────────
 * Three places answer this question — the sweep's SQL, the per-project pass, and the
 * Manager surface — and two of them disagreeing is worse than either answer. A surface
 * reading `enabled: yes` over a project the sweep silently skips is precisely the class of
 * defect that cost four diagnostics captures: a report that states health it has not
 * verified. The SQL mirror in `loadManagedProjects` is pinned to this by a source test.
 */
export function isProjectManaged(tiers: {
  tenant?: TenantManagerDefaultsRow | null;
  project?: ManagerConfigRow | null;
}): boolean {
  return !!tiers.project && resolveTieredManagerPolicy(tiers).enabled;
}

const VALID_PR_POLICIES: ReadonlySet<string> = new Set(['immediate', 'on_green', 'queue']);

/**
 * Normalize a stored/sent ship mode (PRD 48). Unlike {@link normalizePrMergePolicy} it does
 * NOT default: an unknown value is "no opinion" (null), so a malformed column can never
 * pin a mode nobody chose — the tier below decides instead.
 */
export function normalizeShipMode(v: unknown): ShipMode | null {
  return isShipMode(v) ? v : null;
}

/** Normalize an arbitrary PR-policy string, defaulting to the tenant default. */
export function normalizePrMergePolicy(v: unknown): PrMergePolicy {
  return typeof v === 'string' && VALID_PR_POLICIES.has(v)
    ? (v as PrMergePolicy)
    : DEFAULT_MANAGER_POLICY.prMergePolicy;
}

/**
 * Classify a manager designation. 'u:' = human; 'c:' (cloud agent) / 'h:' (host
 * agent) = agent; null/blank = the system service. Mirrors task-owner encoding so
 * "a manager" is the same concept a human manager or an AI agent both fill.
 */
export function resolveManagerKind(managerRef: string | null | undefined): ManagerKind {
  const ref = managerRef?.trim();
  if (!ref) return 'system';
  if (ref.startsWith('u:')) return 'human';
  if (ref.startsWith('c:') || ref.startsWith('h:')) return 'agent';
  return 'system';
}

/** A manager designation decoded into the three task-owner columns (exactly one is
 *  set, or none for the system service). Mirrors the 'u:'/'c:'/'h:' assignee encoding
 *  so a manager run task is owned by the same human/agent that runs the backlog. */
export interface ManagerAssignee {
  assignedUserId: string | null;
  assignedAgentRef: string | null;
  assignedAgentHostId: number | null;
}

/** Decode a manager designation ref into task-owner columns. Unknown/blank → none. */
export function resolveManagerAssignee(managerRef: string | null | undefined): ManagerAssignee {
  const none: ManagerAssignee = { assignedUserId: null, assignedAgentRef: null, assignedAgentHostId: null };
  const ref = managerRef?.trim();
  if (!ref) return none;
  const sep = ref.indexOf(':');
  if (sep < 1) return none;
  const kind = ref.slice(0, sep);
  const val = ref.slice(sep + 1).trim();
  if (!val) return none;
  if (kind === 'u') return { ...none, assignedUserId: val };
  if (kind === 'c') return { ...none, assignedAgentRef: val };
  if (kind === 'h') {
    const hostId = Number(val);
    return Number.isFinite(hostId) ? { ...none, assignedAgentHostId: hostId } : none;
  }
  return none;
}

// ── the fold primitives ─────────────────────────────────────────────────────
//
// Each takes the tiers in ASCENDING precedence order (tenant, then project) and is
// total: an all-silent tier list resolves to the hardcoded default.

/** Last tier with an opinion wins. Used for the tuning knobs. */
function lastSet<T>(fallback: T, ...values: (T | null | undefined)[]): T {
  let out = fallback;
  for (const v of values) if (v !== undefined && v !== null) out = v;
  return out;
}

/**
 * MOST RESTRICTIVE opinion wins, where `false` is the restrictive one — a permission.
 * If NO tier has an opinion the hardcoded default stands; otherwise every tier that
 * does have one must agree, so an explicit `false` anywhere is a hard ceiling that a
 * lower tier cannot re-grant.
 */
type PolicyFlag = boolean | null | undefined;

function combineFlags(mode: 'every' | 'some', fallback: boolean, values: PolicyFlag[]): boolean {
  const set = values.filter((v) => v !== undefined && v !== null);
  return set.length === 0 ? fallback : set[mode]((v) => v === true);
}

const narrowestGrant = (fallback: boolean, ...values: PolicyFlag[]) => combineFlags('every', fallback, values);

/**
 * MOST RESTRICTIVE opinion wins, where `true` is the restrictive one — an obligation.
 * Mirror image of {@link narrowestGrant}: an explicit `true` anywhere is a floor no
 * other tier can relax.
 */
const strictestObligation = (fallback: boolean, ...values: PolicyFlag[]) => combineFlags('some', fallback, values);

/**
 * MOST RESTRICTIVE opinion wins for a GUARDRAIL NUMBER (0364) — the numeric analogue of
 * {@link narrowestGrant}. `pick` says which direction is the safe one: `Math.max` for a
 * threshold that must be waited out (a bigger number is more patient), `Math.min` for a
 * cap (a smaller number does less).
 *
 * Plain last-tier-wins would be wrong here for the same reason it is wrong for the
 * permissions: a project could restore precisely the autonomy the workspace guardrail
 * exists to withhold, just by writing a looser number. Non-finite and out-of-range values
 * are dropped rather than coerced, so a malformed column can never widen a bound.
 */
function tightestBound(
  fallback: number,
  pick: (a: number, b: number) => number,
  values: (number | null | undefined)[],
  range: { min: number; max: number },
): number {
  const set = values.filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= range.min && v <= range.max,
  );
  // The arrow is load-bearing: `reduce(Math.min)` would hand Math.min the accumulator,
  // the value, the INDEX and the ARRAY, and the array coerces to NaN — silently
  // collapsing every guardrail to NaN and disabling the bound it exists to enforce.
  return set.length === 0 ? fallback : set.reduce((a, b) => pick(a, b));
}

/** Bounds on the ceremony guardrail numbers. A stored value outside these is ignored. */
export const AGENT_REASSIGN_IDLE_HOURS_RANGE = { min: 1, max: 24 * 90 } as const;
export const AGENT_REASSIGN_MAX_PER_SESSION_RANGE = { min: 0, max: 50 } as const;

/**
 * THE resolver — fold the tiers into one effective policy.
 *
 * `hardcoded default ← tenant ← project`, each overriding only the fields it sets, with
 * the three authority gates resolved most-restrictive-wins (see the file header for the
 * rule and why `enabled` in particular has to work that way). Pure and total: safe to
 * call with no tiers, one tier, or both, and the only place this precedence exists.
 */
export function resolveTieredManagerPolicy(tiers: {
  tenant?: ManagerPolicyOverride | null;
  project?: ManagerPolicyOverride | null;
}): EffectiveManagerPolicy {
  const tenant = tiers.tenant ?? null;
  const project = tiers.project ?? null;
  const d = DEFAULT_MANAGER_POLICY;

  // A designation is a project-tier concept (the workspace tier has no manager_ref
  // column), so the project's value — including an explicit null meaning "the system
  // service" — is simply the answer whenever the project tier is present.
  const managerRef = lastSet<string | null>(d.managerRef, tenant?.managerRef, project?.managerRef)?.trim() || null;
  // Ship mode (PRD 48) — a plain override; an unknown stored value is "no opinion".
  const projectShip = normalizeShipMode(project?.shipMode);
  const tenantShip = normalizeShipMode(tenant?.shipMode);

  return {
    // Authority gates — most restrictive tier wins.
    enabled: narrowestGrant(d.enabled, tenant?.enabled, project?.enabled),
    allowAutoMerge: narrowestGrant(d.allowAutoMerge, tenant?.allowAutoMerge, project?.allowAutoMerge),
    // A row projected before 0362/0363 backfill carries `undefined`, which reads as "no
    // opinion" here — so a pre-migration read falls back to the SAFE default and can
    // never widen authority.
    requireSignoffToComplete: strictestObligation(
      d.requireSignoffToComplete, tenant?.requireSignoffToComplete, project?.requireSignoffToComplete,
    ),

    // Ceremony autonomy (0364) — the two grants are ceilings like allowAutoMerge, and the
    // two guardrail numbers resolve to the safest opinion rather than the nearest one.
    allowUnattendedCeremonies: narrowestGrant(
      d.allowUnattendedCeremonies, tenant?.allowUnattendedCeremonies, project?.allowUnattendedCeremonies,
    ),
    allowAgentReassignment: narrowestGrant(
      d.allowAgentReassignment, tenant?.allowAgentReassignment, project?.allowAgentReassignment,
    ),
    // A ceiling like the two above (0386): staffing an unconfigured lane starts everything
    // sitting in it, so a workspace `false` must not be re-grantable by one project.
    allowAutoStaffLanes: narrowestGrant(
      d.allowAutoStaffLanes, tenant?.allowAutoStaffLanes, project?.allowAutoStaffLanes,
    ),
    // WORKSPACE-ONLY (1153). The project tier is deliberately not consulted: the operator
    // made review-and-close authority an account-admin decision, so no project row can
    // grant it to itself or withhold it from the workspace.
    managerMayCloseReviewedTickets: lastSet(d.managerMayCloseReviewedTickets, tenant?.managerMayCloseReviewedTickets),
    // PROJECT-ONLY (1177), the mirror image of the line above: how one board is run, not a
    // workspace posture. The tenant tier has no column for it, so consulting it here would
    // read `undefined` forever and invite someone to "fix" that with a second copy of the
    // setting on the workspace row.
    coordinationRequiresManager: project?.coordinationRequiresManager ?? d.coordinationRequiresManager,
    // PROJECT-ONLY (1312), same reasoning: no workspace column exists for it.
    canary: project?.canary ?? d.canary,
    // Longest wait wins: a project may be more patient than the workspace, never less.
    agentReassignIdleHours: tightestBound(
      d.agentReassignIdleHours, Math.max,
      [tenant?.agentReassignIdleHours, project?.agentReassignIdleHours],
      AGENT_REASSIGN_IDLE_HOURS_RANGE,
    ),
    // Smallest cap wins: a project may be tighter than the workspace, never looser.
    agentReassignMaxPerSession: tightestBound(
      d.agentReassignMaxPerSession, Math.min,
      [tenant?.agentReassignMaxPerSession, project?.agentReassignMaxPerSession],
      AGENT_REASSIGN_MAX_PER_SESSION_RANGE,
    ),

    // Tuning knobs — nearest (project) tier wins.
    managerRef,
    managerKind: resolveManagerKind(managerRef),
    prMergePolicy: normalizePrMergePolicy(lastSet<string>(d.prMergePolicy, tenant?.prMergePolicy, project?.prMergePolicy)),
    autoAssign: lastSet(d.autoAssign, tenant?.autoAssign, project?.autoAssign),
    autoBusinessValue: lastSet(d.autoBusinessValue, tenant?.autoBusinessValue, project?.autoBusinessValue),
    autoPrioritize: lastSet(d.autoPrioritize, tenant?.autoPrioritize, project?.autoPrioritize),
    autoSchedule: lastSet(d.autoSchedule, tenant?.autoSchedule, project?.autoSchedule),
    managerType: normalizeManagerType(lastSet<string>(d.managerType, tenant?.managerType, project?.managerType)),
    shipMode: projectShip ?? tenantShip ?? d.shipMode,
    shipModeSource: projectShip ? 'project' : tenantShip ? 'workspace' : 'default',
  };
}

/**
 * Fold a project config row over the hardcoded default — the two-tier shorthand, kept
 * for callers that have no workspace row to hand (and so that "no tenant tier" stays a
 * legal, tested state). Delegates to {@link resolveTieredManagerPolicy}; there is no
 * second copy of the precedence rules.
 */
export function resolveEffectiveManagerPolicy(row: ManagerConfigRow | null | undefined): EffectiveManagerPolicy {
  return resolveTieredManagerPolicy({ project: row ?? null });
}

/**
 * The policy a project with NO config row of its own gets — the workspace posture on its
 * own. Backs the "these are your defaults" summary on the settings surface, so the UI
 * reads the resolved values from the same fold instead of re-deriving them.
 */
export function resolveTenantManagerDefaults(
  row: TenantManagerDefaultsRow | null | undefined,
): EffectiveManagerPolicy {
  return resolveTieredManagerPolicy({ tenant: row ?? null });
}
