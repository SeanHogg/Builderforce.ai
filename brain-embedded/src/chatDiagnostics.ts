import type { SpendSavingsSummary } from './spendSavings';
import { workspaceParkLine, workspaceParkSignal, type ChatDiagnosticsWorkspacePark } from './workspaceParkDiagnostics';

/**
 * chatDiagnostics — a pure serializer for the "Copy diagnostics" action.
 *
 * The plain transcript (turns + tool I/O) answers "what did the model say?"; this
 * answers "what STATE was this chat in?" — the identity + wiring facts you otherwise
 * have to guess at from screenshots: the chat's own project, the tenant, the project
 * Evermind head (version / mode / learned / queued / last-learned), the learn-gate
 * outcome for the last turn, the agents invited into the chat, and the linked tickets.
 *
 * It is the fix for a whole class of "even after N fixes I can't tell what's wrong"
 * loops: the #1 real cause of "Learning · Connected yet nothing learns" is that the
 * CHAT is bound to a different project (or none) than the panel shows — a fact invisible
 * in the UI but dumped plainly here, with a Signals section that names the likely cause.
 *
 * Pure + host-agnostic (no fetch, no DOM): every surface gathers the data its own way
 * and calls this ONE renderer, so the copied report is identical on web and in VS Code.
 */

/**
 * One execution started against a ticket this chat links. Mirrors the API's
 * `ChatRunRecord` (`application/brain/chatRunHistory.ts`) — kept structural here so the
 * serializer stays pure and host-agnostic, exactly like every other field it renders.
 */
export interface ChatDiagnosticsRun {
  executionId: number;
  taskId: number;
  taskTitle?: string | null;
  agentRef?: string | null;
  agentName?: string | null;
  status: string;
  /** `user:<id>` | `system:lane-auto` | `system:coordinator` | … — WHICH pathway started it. */
  submittedBy: string;
  source?: string;
  /** WHERE it executed: 'durable' (the one cloud runtime) | 'github_actions'. */
  executor?: string | null;
  /**
   * What served its shell and working tree: 'container' | 'actions' | 'none'. Reported
   * because it decides what the run was CAPABLE of — a run with no sandbox edited over
   * the git API and could not compile what it wrote — and from inside the transcript the
   * two are indistinguishable.
   */
  sandbox?: string | null;
  /** The on-prem machine this run was delivered to, when it was one. */
  hostId?: number | null;
  hostName?: string | null;
  /** Did the finished run leave a commit / PR / merge / lane move behind? Null = not judged. */
  produced?: boolean | null;
  errorMessage?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
}

/** The chat's execution history, as gathered. */
export interface ChatDiagnosticsRuns {
  /** How many runnable tickets this chat links — the denominator for "nothing ran". */
  linkedRunnableTickets: number;
  runs: ChatDiagnosticsRun[];
  /** Distinct `submittedBy` labels across those runs. */
  dispatchers: string[];
  /** Distinct executors across those runs ('container' | 'durable' | 'on-prem' | …). */
  executors?: string[];
}

/** The project Evermind head/activity snapshot, as the panel reads it. */
export interface ChatDiagnosticsEvermind {
  version: number;
  mode: string;
  inferenceEnabled?: boolean;
  teacherModel?: string | null;
  /** Merged contributions to date — the panel's "Learned". */
  contributions?: number;
  /** Queued-but-not-yet-merged contributions — the panel's "Queued". */
  pending?: number;
  /** ISO timestamp of the last merge, or null if never — the panel's "Last learned". */
  lastLearnedAt?: string | null;
}

/** One metered resource, mirroring the `/api/consumption` meter snapshot shape. */
export interface ChatDiagnosticsMeter {
  /** 'ai_credits' | 'ingestion' | 'error_events' | 'outbound_fetches' | 'cloud_runs' */
  key: string;
  /** 'credits' | 'bytes' | 'events' | 'fetches' | 'runs' */
  unit: string;
  used: number;
  /** Monthly allowance; -1 = unlimited. */
  limit: number;
  unlimited: boolean;
  /** Remaining this month; -1 when unlimited. */
  remaining: number;
  /** 0–100; 0 when unlimited. */
  percentUsed: number;
}

/**
 * WHO the user is to the platform and WHAT they are allowed to spend — the half of
 * "why is this chat behaving like that?" that identity + Evermind state can't answer.
 *
 * The motivating case is a brand-new signup: free plan, no card, a small token
 * allowance and no premium/frontier entitlement. From the outside that looks
 * indistinguishable from a broken install ("it picked a weak model", "it stopped
 * answering") — so the report states the plan, the billing status, the month-to-date
 * meters, and the model entitlement explicitly, and the Signals section names the
 * consequence rather than leaving the reader to infer it.
 */
export interface ChatDiagnosticsAccount {
  /** Effective plan key ('free' | 'pro' | …) as the API resolves it. */
  plan?: string | null;
  /** Billing status ('none' = no payment method on file, 'trialing', 'active', …). */
  billingStatus?: string | null;
  /** Current metering period — when the allowances reset. */
  periodStart?: string | null;
  resetsAt?: string | null;
  /** Month-to-date usage vs allowance for every metered resource. */
  meters?: ChatDiagnosticsMeter[];
  /** The model in force for this chat (absent ⇒ the gateway routes per turn). */
  model?: string | null;
  /** Which purse funds `model`: 'byo:<vendor>' | 'plan' | 'premium' | 'auto'. */
  modelFunding?: string | null;
  /** The failover policy in force and the failovers taken (PRD 51 D3), already a line (`describeFailoverPolicy`). */
  failoverPolicy?: string | null;
  /** Whether the plan entitles the tenant to premium/frontier models. */
  canUsePremiumModels?: boolean;
  /** How many models the plan pool currently offers. */
  planModelCount?: number;
  /** Connected bring-your-own provider keys (empty ⇒ every turn is plan-funded). */
  byoProviders?: string[];
  /**
   * Which account ACTUALLY served this chat's turns, across EVERY turn of the trace:
   * `own` · `shared` · `shared_byo_unused` when all turns agree, `mixed` when they differ. Null when no
   * turn recorded one. The plan signal reads it so it never claims "funded by the shared
   * free pool" over turns the tenant's own key paid for.
   */
  servedBy?: string | null;
  /** Client build + gateway it is talking to, so a report pins the exact surface. */
  extensionVersion?: string | null;
  baseUrl?: string | null;
}

/**
 * WHICH purse funds a model, as a machine key: `auto` (no pin — the gateway routes per
 * turn), `evermind` (the project's own learned head), `byo:<vendor>` (the tenant's own
 * connected account), `plan` (in the plan pool, included), or `premium` (metered at
 * cost + per-request fee).
 *
 * ONE decision, two consumers: the chat header renders a localized sentence from it and
 * the diagnostics report records it. Kept here (not in a UI file) so the sentence a user
 * READS and the key a support report SHOWS can never disagree.
 */
export function classifyModelFunding(
  model: string | null | undefined,
  surface: { data?: Array<{ id?: string }>; byo?: { models?: Array<{ id?: string; vendor?: string }> } } | null | undefined,
): string {
  if (!model) return 'auto';
  // A `project_evermind:<id>` pin is a plan FEATURE — the gateway expands it to the
  // project's current learned head — not a catalog model. It is in no pool, so the
  // fall-through below used to call it `premium`, which on a free plan raised a
  // "premium model, plan not entitled" warning about a model the user never picked
  // and the gateway serves happily.
  if (model.startsWith(PROJECT_EVERMIND_MODEL_PREFIX)) return 'evermind';
  const byo = (surface?.byo?.models ?? []).find((m) => m.id === model);
  if (byo?.vendor) return `byo:${byo.vendor}`;
  if ((surface?.data ?? []).some((m) => m.id === model)) return 'plan';
  return 'premium';
}

import { DEFAULT_TOOL_LIMIT } from '@builderforce/agent-run';
import type { ShipMode, ShipPolicySource } from '@builderforce/run-guards';
import { formatAdvertised } from './toolExposure';
import { PROJECT_EVERMIND_MODEL_PREFIX } from './modelChoice';

/** Everything the diagnostics block needs — already gathered by the host (pure in). */
/**
 * How big the conversation is and WHERE its full dialogue lives. A copied report is
 * trimmed (results capped, long chats summarized), so a reader needs the count to know
 * what they are not seeing and the location to go and read it.
 */
export interface ChatDiagnosticsHistory {
  /** Every message the surface holds for this chat, step rows included. */
  messages: number;
  /** Of those, the run's persisted tool/LLM/memory step rows. */
  steps: number;
  /** Events available to the report from live and recovered traces. */
  traceSteps?: number;
  /** Where the full dialogue is stored — a local file on the VSIX, the chat URL on the web.
   *  Null when the surface did not say. */
  location: string | null;
}

export interface ChatDiagnosticsData {
  surface?: string;
  chatId?: number | null;
  chatTitle?: string | null;
  /** Message/step counts and where the full history lives. */
  history?: ChatDiagnosticsHistory | null;
  /** 'shared' | 'locked' — who can see the chat. */
  chatVisibility?: string | null;
  /**
   * The chat's MODE — 'chat' (answer the question) or 'work' (file it, staff it, run it).
   *
   * Reported because it decides what the run was OBLIGED to do, and therefore what counts
   * as a failure: "it made a plan and stopped" is the correct behaviour in chat mode and a
   * broken run in work mode. A report that omits it makes those two indistinguishable.
   */
  mode?: string | null;
  /**
   * The SHIP POLICY the chat's last run worked under (PRD 48): its mode, where it came from,
   * and the PUBLISH HOLD (incident #56886) when one narrowed it — which user turn set it, and
   * that turn's words. Reported because it decides what "finished" means: a change left
   * uncommitted under `leave_uncommitted` is policy, not a parked ticket, so a report without
   * it reads a deliberate rule as an unfinished execution. Null when no run recorded one and
   * no hold is in force.
   */
  shipPolicy?: { mode: ShipMode; source: ShipPolicySource; hold?: { messageNumber: number; text: string } } | null;
  /**
   * The questions this chat has PROMPTED but not yet had answered — an `ask_user` that
   * settled the run terminally, blocking on a human. Reported because the report
   * otherwise reads the chat as finished (the run ended), while the user is actually
   * still being asked to decide. Absent means NOT GATHERED; an empty list means none
   * pending.
   */
  pendingQuestions?: Array<{ text: string }> | null;
  /** The chat's OWN project (what the learn gate keys on), or null when unattached. */
  projectId?: number | null;
  projectName?: string | null;
  /**
   * The project the surrounding UI/panel currently has SELECTED — `null` when nothing is
   * selected. Always reported (never conditionally omitted): "no project is selected" and
   * "a project IS selected but the chat never adopted it" have opposite causes and
   * opposite fixes, and a report that prints only the chat's project renders them
   * identically as `Chat's project: none`. Reading that ambiguity the wrong way once cost
   * a wrong revert.
   */
  selectedProjectId?: number | null;
  /** Display name for {@link selectedProjectId}, when the host holds one. */
  selectedProjectName?: string | null;
  tenantId?: number | string | null;
  userId?: string | null;
  /**
   * The tenant the surrounding UI currently ACTS AS (its selected workspace) — distinct
   * from {@link tenantId}, which is decoded from the token's own claims. A mismatch is
   * what makes a platform write die with 403 "Project belongs to a different workspace"
   * (a parked re-scope hands back another tenant's token while the workspace selection
   * still points elsewhere), so the report names BOTH. Printed only when gathered — an
   * absent line means "not gathered", never "no workspace selection".
   */
  workspaceTenantId?: number | string | null;
  /**
   * Present only while the selected workspace is PARKED (the host could not re-scope its token to
   * it, so requests for it are not sent): why, since when, and which tenant the key acts as.
   * Replaces the bare MISMATCH line with the reason and the remedy (see `workspaceParkDiagnostics.ts`).
   */
  workspacePark?: ChatDiagnosticsWorkspacePark | null;
  /**
   * The caller's WORKSPACE (tenant) role — 'viewer' | 'contributor' | 'developer' |
   * 'manager' | 'owner', as the surface knows it.
   *
   * Reported because a whole class of failures is a ROLE GATE, not a wiring fault:
   * every mutating built-in tool (`tasks.create`, …) requires at least `developer`,
   * so a chat whose caller is seated as a `contributor` (the canvas-collaborator
   * default) dies on HTTP 403 for everything that changes workspace data. Without
   * this line the report's failed steps are unexplained refusals; with it, the cause
   * and the remedy are stated. Rendered ONLY when the surface actually knows the role
   * — a missing line means "not gathered", never "no role".
   */
  role?: string | null;
  /** The project Evermind head for the CHAT's project (not the selected one). */
  evermind?: ChatDiagnosticsEvermind | null;
  /** The server learn-gate outcome for the most recent assistant turn, if known. */
  lastLearn?: { learned: boolean; version: number; reason?: string | null } | null;
  /**
   * The agents invited into this chat.
   *
   * `name` is optional only because a client can be talking to an API that predates it;
   * where it is present it is what gets printed. It used to be absent entirely, and the
   * report rendered the raw `agentRef` — so a chat staffed with Bob, John and the
   * Manager copied out as three uuids, and the one question the line exists to answer
   * ("who is on this?") could not be answered from the report at all.
   */
  agents?: Array<{ agentRef: string; role: string; name?: string; builtinKind?: string | null }>;
  /**
   * What has actually RUN for this chat — the pathway half of the report.
   *
   * Invited agents and linked tickets describe INTENT; this describes EXECUTION, and
   * the gap between them is the single most common thing a reader is trying to see. A
   * chat with agents, tickets and no runs has a staffing failure; the same chat with
   * runs that all failed has a runtime one; the same chat with runs started by
   * `system:lane-auto` was never driven from the conversation. None of those were
   * distinguishable before this section existed.
   *
   * Absent means NOT GATHERED (an older surface, a failed read) and is reported as such
   * — never as "nothing ran", which is a different and much stronger claim.
   */
  runs?: ChatDiagnosticsRuns | null;
  /** Successful local edit, commit and push calls observed in the trace. */
  sessionWork?: number | null;
  /** 1 when the trace confirms a push to the base branch. Null when unmeasured. */
  sessionShipped?: number | null;
  /** False when the ticket snapshot could not be read. */
  ticketSnapshotAvailable?: boolean;
  /** Recent link receipts missing from the separately fetched ticket snapshot. */
  ticketLinksOutsideSnapshot?: Array<{ ticketId: string; chatId: number }>;
  tickets?: Array<{ kind: string; ref: string; label?: string; linkType?: string; status?: string }>;
  /** Plan, quota and model entitlement for the signed-in tenant (see the interface). */
  account?: ChatDiagnosticsAccount | null;
  /**
   * This chat's own dollar cost (`BrainChat.spend`). Plan meters above are quota
   * counters and stay at 0 on an unlimited plan even when the chat spent money.
   */
  spend?: SpendSavingsSummary | null;
  /**
   * How many tools the model could actually call, and why not more. Without this
   * a tool-less Brain ("I don't have that data", zero tool calls) is
   * indistinguishable from a model that simply chose not to call anything — the
   * exact ambiguity that made a silent MCP-catalog failure impossible to diagnose.
   *
   * `advertisedMin`/`advertisedLastTurn` are the OBSERVED per-turn numbers, read off
   * the run's trace (`toolExposureInTrace`). They exist because this line used to
   * render the per-turn CEILING (`up to 64 advertised`) while the Diagnostics block
   * directly below it rendered the real measured range off the same run — two lines
   * in one report answering the same question differently, and the ceiling was the
   * one that was always wrong for the turn that actually failed.
   */
  tools?: {
    count: number;
    error?: string | null;
    loading?: boolean;
    /** Fewest tools advertised on any measured turn; null when no turn was measured. */
    advertisedMin?: number | null;
    /** Tools advertised on the LAST measured turn; null when no turn was measured. */
    advertisedLastTurn?: number | null;
  } | null;
  /**
   * Which BUILD produced this capture. Without it a dump taken minutes before a
   * deploy is indistinguishable from one taken after, so a fixed bug reads as
   * unfixed — which is exactly what happened while debugging chat #71.
   */
  versions?: {
    ui?: string | null;
    api?: string | null;
    /**
     * Short SOURCE HASH of the client build.
     *
     * A version names a RELEASE, not an ARTIFACT: a client can be rebuilt and
     * redistributed under the same version with different code, at which point `ui`
     * alone makes a fixed bug read as unfixed. On 2026-07-25 exactly that happened —
     * two `2026.7.104` VSIXes, one with an agent-stall recovery fix and one without,
     * and the report said `UI 2026.7.104` for both. This is the field that separates
     * them; `"dev"` means the surface was not running a packaged artifact at all.
     */
    uiBuildId?: string | null;
    /** When the client artifact was built, so two builds of the same source are orderable. */
    uiBuiltAt?: string | null;
    /** The WEBVIEW bundle's own source hash, where the surface has one. See below. */
    webviewBuildId?: string | null;
    webviewBuiltAt?: string | null;
    /** One line on whether this machine can run POSIX shell scripts — the fact that
     *  decides whether the `git_sync_latest` / `git_undo` / `git_redo` tools work at
     *  all, and which used to surface only as a raw `cmd.exe` error inside one tool
     *  result that named neither the cause nor anything to check. */
    posixShell?: string | null;
  } | null;
}

function fmtProject(id: number | null | undefined, name?: string | null): string {
  if (id == null) return 'none';
  return name ? `${name} (#${id})` : `#${id}`;
}

/** Human label per meter key — unknown keys fall back to the raw key. */
const METER_LABEL: Record<string, string> = {
  ai_credits: 'AI credits',
  ingestion: 'Data ingested',
  error_events: 'Error events',
  outbound_fetches: 'Web fetches',
  cloud_runs: 'Cloud runs',
};

/** Render a meter amount in its own unit (bytes get scaled; everything else counts). */
function fmtMeterValue(value: number, unit: string): string {
  if (value < 0) return '∞';
  if (unit !== 'bytes') return value.toLocaleString('en-US');
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = value / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${units[i]}`;
}

/** "12,345 / 250,000 credits (5%) · 237,655 left" — or "… (unlimited)". */
function fmtMeter(m: ChatDiagnosticsMeter): string {
  const label = METER_LABEL[m.key] ?? m.key;
  if (m.unlimited) return `${label}: ${fmtMeterValue(m.used, m.unit)} used (unlimited)`;
  return `${label}: ${fmtMeterValue(m.used, m.unit)} / ${fmtMeterValue(m.limit, m.unit)}`
    + ` (${m.percentUsed}%) · ${fmtMeterValue(m.remaining, m.unit)} left`;
}

/** The token meter is the one that actually stops a chat mid-turn (gateway 402). */
function tokenMeter(a: ChatDiagnosticsAccount | null | undefined): ChatDiagnosticsMeter | undefined {
  return (a?.meters ?? []).find((m) => m.key === 'ai_credits');
}

/** How close a metered allowance is to stopping turns. */
export type AllowanceState = 'ok' | 'warn' | 'exhausted';

/**
 * Classify a token allowance. THE single definition of the thresholds — the
 * diagnostics signals below and any host banner must agree on when to warn, or a
 * user gets a scary banner and a calm report (or vice versa).
 *
 * Takes the structural meter shape, so hosts can pass their own
 * `/api/consumption` snapshot meter without converting it.
 *
 * `unlimited` is authoritative: a tenant the gateway does not cap must never be
 * told it is out of tokens, however large `used` grows.
 */
export function allowanceState(
  meter: { unlimited: boolean; remaining: number; percentUsed: number } | null | undefined,
): AllowanceState {
  if (!meter || meter.unlimited) return 'ok';
  if (meter.remaining <= 0) return 'exhausted';
  return meter.percentUsed >= 80 ? 'warn' : 'ok';
}

/**
 * Compute the actionable "why isn't this working?" signals from the raw facts, so the
 * report NAMES the likely cause instead of leaving the reader to correlate numbers.
 * Ordered most-actionable first. Returns [] when nothing is obviously wrong.
 */
const TASK_TERMINAL = new Set(['done', 'completed', 'archived', 'cancelled', 'canceled']);
const CEREMONY_TERMINAL = new Set(['completed', 'done', 'closed', 'cancelled', 'canceled', 'archived']);

/**
 * A linked ticket the session percent still owes. Terminal vocabulary is the
 * one each kind actually uses — a spec is `complete`, a roadmap is `shipped`,
 * a task/gap/epic is `done`. Unknown status is not treated as open.
 */
function linkedTicketIsOpen(ticket: { kind: string; status?: string }): boolean {
  const status = ticket.status?.trim().toLowerCase();
  if (!status) return false;
  switch (ticket.kind) {
    case 'spec':
      return status !== 'complete';
    case 'roadmap':
      return status !== 'shipped';
    case 'task':
    case 'gap':
    case 'epic':
      return !TASK_TERMINAL.has(status);
    case 'retro':
    case 'poker':
      return !CEREMONY_TERMINAL.has(status);
    default:
      return false;
  }
}

function diagnosticsSignals(d: ChatDiagnosticsData): string[] {
  const out: string[] = [];
  const ev = d.evermind;

  // A parked workspace is why identity, the tool catalog and every run fail: named FIRST.
  if (d.workspacePark) out.push(workspaceParkSignal(d.workspacePark));

  // #1 real cause: the chat isn't bound to a project (the learn gate keys on the
  // CHAT's projectId, not the panel's selected project).
  if (d.projectId == null || d.lastLearn?.reason === 'not-attached') {
    // Two DIFFERENT faults present as one line unless the selected project is named:
    // nothing to adopt (the user has no project selected at all) vs. a broken adopt (a
    // project IS selected and the chat still came up unattached). Branch on it, so the
    // reader is pointed at the right fix instead of guessing between them.
    const unattached =
      "⚠️ Chat is NOT attached to a project (chat.projectId is null). The learn gate keys on the CHAT's project, so this chat contributes NOTHING to any Evermind — even though the panel shows the selected project as connected.";
    if (d.selectedProjectId == null) {
      out.push(
        `${unattached} No project is selected in the sidebar either, so there was nothing for the chat to adopt — SELECT a project, then re-open the chat. (Not an adopt bug.)`,
      );
    } else {
      out.push(
        `${unattached} A project IS selected (${fmtProject(d.selectedProjectId, d.selectedProjectName)}) and the chat still came up unattached, so the ADOPT path is the fault, not the selection — investigate the self-heal that binds an open chat to the active project.`,
      );
    }
  } else if (d.selectedProjectId != null && d.selectedProjectId !== d.projectId) {
    out.push(
      `⚠️ Chat's project (#${d.projectId}) differs from the panel's selected project (#${d.selectedProjectId}). The Evermind panel reflects the SELECTED project; this chat feeds project #${d.projectId}. They are different models — compare the versions below.`,
    );
  }

  if (ev && ev.version < 1) {
    out.push(
      `⚠️ The chat's project Evermind is UNSEEDED (v0). Until a base model is seeded (version ≥ 1) the gate returns "not-seeded" and no turn contributes. This is why a learn step can report v0.`,
    );
  }
  if (ev && ev.version >= 1 && ev.mode !== 'connected') {
    out.push(`⚠️ The chat's project Evermind is "${ev.mode}" (not connected) — read-only, so turns don't contribute.`);
  }
  // The gate reports the head it EVALUATED, and the contribution is queued behind it — so
  // once that learn lands the head is AHEAD of the reported version. That is the learn
  // arriving, not a fault (it fired on every healthy learning chat: "reported v22 · head
  // v23"). Only a head BEHIND the learn step is impossible for one head, since a queued
  // learn only ever moves it forward.
  if (d.lastLearn && d.lastLearn.learned && ev && ev.version >= 1 && ev.version < d.lastLearn.version) {
    out.push(
      `⚠️ Last turn's learn step evaluated v${d.lastLearn.version} but the chat's project head is v${ev.version} — BEHIND it. A queued learn only moves a head forward, so the learn step and the panel are resolving DIFFERENT projects/heads.`,
    );
  }
  // A pending question is the signal that the chat is blocked on a HUMAN, not finished.
  // The run has already ended (settled terminally on an ask_user), so every count below
  // reads as "done" — this is the one line that says it is not.
  const pending = d.pendingQuestions ?? [];
  if (pending.length > 0) {
    out.push(
      `⚠️ ${pending.length} question(s) are PENDING a human answer — the run ended on an ask_user and the chat is blocked until they are answered: ${pending.slice(0, 3).map((q) => `"${q.text.slice(0, 120)}"`).join('; ')}${pending.length > 3 ? `; …and ${pending.length - 3} more` : ''}`,
    );
  }

  const agentCount = d.agents?.length ?? 0;
  if (agentCount === 0) {
    out.push('ℹ️ No agents are invited into this chat (chats.list_agents is empty), so dispatched agents post nothing back here.');
  }

  // THE STAFFING GAP. Agents were invited, tickets were linked, and nothing ever ran —
  // which from inside the transcript is indistinguishable from a chat whose agents are
  // working on it. This is the signal that makes chat #103 legible on the first read:
  // three agents present, seven tickets linked, every code change made by the local
  // session, and no line anywhere saying so.
  const runs = d.runs;
  const selfServed = (d.sessionWork ?? 0) > 0;
  if (runs && agentCount > 0 && runs.linkedRunnableTickets > 0 && runs.runs.length === 0 && selfServed) {
    // The session changed and shipped the code itself — no dispatch was needed, so the
    // empty history is the editor path working, not a staffing gap (chat #275).
    out.push(
      `ℹ️ Self-served: the session recorded ${d.sessionWork} successful local work calls. The execution snapshot shows no dispatch for its ${runs.linkedRunnableTickets} runnable ticket(s).`,
    );
  } else if (runs && agentCount > 0 && runs.linkedRunnableTickets > 0 && runs.runs.length === 0) {
    const names = (d.agents ?? []).map((a) => a.name?.trim() || a.agentRef).join(', ');
    out.push(
      `⚠️ ${agentCount} agent(s) are in this chat (${names}) and ZERO runs have ever been started against its ${runs.linkedRunnableTickets} runnable ticket(s).`
        + ' The work was filed and staffed on paper; nobody was dispatched. Anything that got done was done by this session itself.'
        + ' Start one with the ▶ control on a linked ticket, or ask in-chat for the agent to be dispatched.',
    );
  }
  // Runs exist but none came from a person in this conversation — the work is moving,
  // just not because anyone asked here. Worth saying, because "it is running" and "it is
  // running for an unrelated reason" lead to different next actions.
  if (runs && runs.runs.length > 0 && !runs.dispatchers.some((dsp) => dsp.startsWith('user:'))) {
    out.push(
      `ℹ️ Every run on this chat's tickets was started by ${runs.dispatchers.join(', ')} — none by a person pressing Run. This conversation has not dispatched anything itself.`,
    );
  }
  // WHERE the runs could not build. A run with no sandbox has no shell at all, so it
  // edits over the git API and provably never compiled, type-checked or tested what it
  // wrote. From the transcript that is invisible: the run is green, the diff looks
  // plausible, and the first person to find out is whoever pulls the branch. Every plan
  // gets a sandbox, so the cause is on the run's own timeline (`runtime.sandbox`).
  const ran = runs?.runs ?? [];
  if (ran.length > 0) {
    const shellless = ran.filter((r) => runHasShell(r) === false);
    if (shellless.length === ran.length) {
      out.push(
        `⚠️ All ${ran.length} run(s) on this chat ran WITHOUT a sandbox shell: none of them could build, type-check or test the code they wrote. The run timeline's runtime.sandbox event says why (no container bound, the ticket's repository could not be cloned, or the sandbox failed to open).`,
      );
    } else if (shellless.length > 0) {
      out.push(
        `ℹ️ ${shellless.length} of ${ran.length} run(s) ran without a sandbox shell and could not build or test their own output (runs ${shellless.slice(0, 5).map((r) => `#${r.executionId}`).join(', ')}).`,
      );
    }
    const unknown = ran.filter((r) => r.executor == null && r.hostId == null);
    if (unknown.length === ran.length) {
      out.push(
        `ℹ️ No run on this chat recorded WHERE it executed. These predate the executor stamp, so "did it have a shell?" is unanswerable from here — read the runs' own tool audit.`,
      );
    }
  }
  // Completed runs that left nothing behind. The status says success; `produced` says
  // the branch, the PR and the lane are all untouched. Counting only FAILED runs is how
  // a board reached thousands of green executions against three finished tickets.
  const hollow = (runs?.runs ?? []).filter((r) => r.produced === false && r.status === 'completed');
  if (hollow.length > 0) {
    out.push(
      `⚠️ ${hollow.length} run(s) on this chat COMPLETED without producing anything — no commit, PR, merge or lane move (runs ${hollow.slice(0, 5).map((r) => `#${r.executionId}`).join(', ')}). A green run that shipped nothing is not progress; read those runs' output before dispatching the same work again.`,
    );
  }
  // The session percent is the weighted mean of EVERY linked ticket, not "did a
  // run finish". A reader who sees a green execution history and a 50% session
  // cannot tell which tickets are still open, or why nobody flipped them.
  const open = (d.tickets ?? []).filter(linkedTicketIsOpen);
  if (open.length > 0) {
    const shown = open.slice(0, 8);
    out.push(
      `⚠️ ${open.length} linked ticket(s) are still open. The session percent is the weighted mean of every linked ticket — a completed run does not close a spec, roadmap, epic or gap, and a ticket whose acceptance is unmet must not be flipped to done to make that percent read 100.`,
    );
    for (const tk of shown) {
      const title = tk.label ? ` "${tk.label}"` : '';
      out.push(`ℹ️ Still open: ${tk.kind} #${tk.ref}${title} (${tk.status}).`);
    }
    if (open.length > shown.length) {
      out.push(`ℹ️ …and ${open.length - shown.length} more open linked ticket(s).`);
    }
  }

  // Tool availability outranks most other causes: with no tools the model CANNOT
  // fetch anything, so every data question ends in "I don't have that" or an
  // announced-but-never-made call, with zero tool calls in the trace.
  const tools = d.tools;
  if (tools && !tools.loading) {
    if (tools.error) {
      out.push(
        `⚠️ The MCP tool catalog FAILED to load (${tools.error}), so the Brain has ${tools.count} tools and cannot fetch project data. Turns will say "I don't have that data" or announce a tool call and stop — with 0 tool calls in the trace. This is a wiring fault, not a model fault.`,
      );
    } else if (tools.count === 0) {
      out.push(
        '⚠️ The model has ZERO tools registered, so it cannot read tasks, projects, or any platform data — every data question can only be answered from the prompt. Expect "I don\'t have that data" and 0 tool calls. Check that McpExtensionsBridge is mounted and `/llm/v1/mcp/tools` returns a catalog.',
      );
    } else if (tools.advertisedMin === 0) {
      // A full registry and a turn that was handed NOTHING is the failure a ceiling
      // could never show: the catalog reads healthy, the model reads uncooperative,
      // and the relevance selection is the thing that actually broke.
      out.push(
        `⚠️ A turn in this run was advertised ZERO tools even though ${tools.count} are registered — the per-turn relevance selection, not the catalog, is what left the model empty-handed. Any "I don't have that data" answer on that turn is a selection fault, not a model fault.`,
      );
    }
  }

  // Account signals — the "it's not broken, you're on the free tier" class of cause.
  // A brand-new signup hits all of these at once, and every one of them presents as a
  // capability bug (weak model, refused request, turn that stops) unless it is named.
  const acct = d.account;
  const tokens = tokenMeter(acct);
  if (acct) {
    const free = acct.plan === 'free';
    const noCard = acct.billingStatus === 'none' || acct.billingStatus == null;
    // Each expectation is DERIVED from the data, never asserted from the plan name alone:
    // a free tenant can be premium-entitled and pay for its turns with its own key (chat
    // #275 ran Opus on the tenant's Anthropic key while this line said "no premium models,
    // funded by the shared free pool").
    const premium = acct.canUsePremiumModels === true;
    // `servedBy` is aggregated over every turn: `own` only when ALL were own-key, `mixed`
    // when some were and some were not — in which case neither funding claim is made.
    const mixed = acct.servedBy === 'mixed';
    const ownFunded = acct.servedBy === 'own' || (!mixed && (acct.modelFunding ?? '').startsWith('byo:'));
    if (free && noCard) {
      const expect = ['the smaller monthly credit allowance'];
      if (!premium) expect.push('no premium/frontier models');
      if (!ownFunded && !mixed) expect.push('turns funded by the shared free pool');
      const facts = [
        ...(premium ? ['premium/frontier models ARE entitled on this tenant'] : []),
        ...(ownFunded ? ["this chat's turns were paid by your own connected provider account, not the shared pool"] : []),
        ...(mixed ? ["this chat's turns were served by more than one account (some by your own key, some by the shared pool)"] : []),
      ];
      out.push(
        `ℹ️ Free plan with NO payment method on file. Expect ${expect.length > 1 ? `${expect.slice(0, -1).join(', ')}, and ${expect[expect.length - 1]}` : expect[0]} — none of this is a fault.`
          + (facts.length ? ` (${facts.join('; ')}.)` : '')
          + ` Adding a card (or connecting your own provider account) lifts ${expect.length === 3 ? 'all three' : 'these limits'}.`,
      );
    } else if (free) {
      out.push(`ℹ️ Free plan — ${premium ? 'premium/frontier models ARE entitled on this tenant' : 'premium/frontier models are not entitled'} and the monthly credit allowance is the free tier's.`);
    }
    if (acct.billingStatus === 'past_due') {
      out.push('⚠️ Billing status is past_due — plan entitlements may be suspended until payment succeeds, which reads as sudden model/quota downgrade.');
    }
    const tokenState = allowanceState(tokens);
    if (tokens && tokenState === 'exhausted') {
      out.push(
        `⚠️ AI credit allowance is EXHAUSTED (${tokens.used.toLocaleString('en-US')} / ${tokens.limit.toLocaleString('en-US')} this period). The gateway returns 402 \`ai_credits_exhausted\` for paid models (Auto keeps working), so those turns fail or stop mid-answer until ${acct.resetsAt ?? 'the period resets'}.`,
      );
    } else if (tokens && tokenState === 'warn') {
      out.push(
        `⚠️ AI credit allowance is ${tokens.percentUsed}% used (${tokens.remaining.toLocaleString('en-US')} left, resets ${acct.resetsAt ?? 'at period end'}). Long turns may be cut off by the cap before the model finishes.`,
      );
    }
    if (acct.modelFunding === 'premium' && acct.canUsePremiumModels === false && !ownFunded) {
      out.push(
        `ℹ️ The shared plan does not cover the configured premium model "${acct.model}". See the run trace for the model served and any provider failure or fallback.`,
      );
    }
    if ((acct.byoProviders?.length ?? 0) === 0 && free && !ownFunded) {
      out.push('ℹ️ No bring-your-own provider accounts connected, so every turn spends the plan allowance above. Connecting your own Claude/OpenAI account makes turns $0 against the plan.');
    }
  }
  return out;
}

/** How many runs the report prints in full before it summarises the rest. */
const MAX_RUNS_LISTED = 10;

/**
 * Plain-English gloss for a `submitted_by` label — WHICH pathway started a run.
 *
 * The raw label is kept beside the gloss, never replaced by it: `system:lane-auto` and
 * `user:22c5fd96…` are the facts, and a reader who knows the vocabulary should not have
 * to trust a translation. The gloss is there for the reader who does not.
 */
function dispatcherGloss(submittedBy: string): string {
  if (submittedBy.startsWith('user:')) return 'a human pressed Run';
  if (submittedBy.startsWith('system:lane-auto')) return 'board autonomy, not this conversation';
  if (submittedBy.startsWith('system:coordinator')) return "the manager's coordination pass";
  if (submittedBy.startsWith('manager:')) return 'the manager';
  if (submittedBy.includes('lane-approver')) return 'a lane approver';
  // composeDispatcherLabel('system:auto-exec', 'producer'|'reviewer', roleKey),
  // or the bare sweep label in autonomousExecutionSweep.
  if (submittedBy.startsWith('system:auto-exec')) return autoExecGloss(submittedBy);
  return 'unrecognised dispatcher';
}

/** `system:auto-exec[:producer|reviewer[:role]]` — board autonomy, with the role when it was composed. */
function autoExecGloss(submittedBy: string): string {
  const rest = submittedBy.slice('system:auto-exec'.length).replace(/^:/, '');
  const [kind, ...roleParts] = rest.split(':').filter(Boolean);
  const role = roleParts.join(':');
  if (kind === 'producer') return role ? `board autonomy, producing as ${role}` : 'board autonomy (auto-exec producer)';
  if (kind === 'reviewer') return role ? `board autonomy, reviewing as ${role}` : 'board autonomy (auto-exec reviewer)';
  return 'board autonomy (auto-exec)';
}

/**
 * WHERE a run executed, in the terms that decide what it could do. The distinction the
 * gloss exists for is capability, not hosting: 'durable' is not a smaller container, it
 * is a surface with no shell at all.
 */
function executorGloss(executor: string | null | undefined, sandbox?: string | null): string {
  if (executor === 'on-prem') return "on-prem machine (real shell, the machine's own clone)";
  if (sandbox === 'container') return 'cloud, container sandbox (real shell + clone — can build, type-check and test)';
  if (sandbox === 'actions' || executor === 'github_actions') return "cloud, GitHub Actions sandbox (the repo's own runner)";
  if (sandbox === 'none') return 'cloud, NO sandbox (edits over the git API; cannot build or test)';
  // A run from before the sandbox stamp: a `container` ran its own loop with a shell, a
  // `durable` one had none.
  if (executor === 'container') return 'container (real shell + local clone — can build, type-check and test)';
  if (executor === 'durable') return 'durable (serverless, NO shell — edits over the git API; cannot build or test)';
  return 'executor not recorded';
}

/** Could this run compile what it wrote? `false` only when we KNOW it could not. */
function runHasShell(run: { executor?: string | null; sandbox?: string | null }): boolean | null {
  if (run.sandbox) return run.sandbox !== 'none';
  if (run.executor === 'durable') return false;
  if (run.executor === 'container' || run.executor === 'on-prem' || run.executor === 'github_actions') return true;
  return null;
}

/** `2026-09-21T03:45:34.121Z` → `2026-09-21 03:45` — a timestamp a person can scan. */
function shortTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso;
}

/**
 * The EXECUTION HISTORY section: what actually ran for this chat, and who started it.
 *
 * Three outcomes, and they are deliberately worded so they cannot be confused:
 *  - NOT GATHERED   — the surface did not read it. Says so; claims nothing.
 *  - nothing to run — the chat links no runnable ticket, so an empty history is
 *                     arithmetic rather than evidence.
 *  - zero runs      — the chat HAS runnable tickets and none was ever dispatched. This
 *                     is the finding, and it is the one a report could not state before:
 *                     the transcript of a chat whose work was done by the local session
 *                     is indistinguishable from one whose agents are working on it.
 */
function runHistoryLines(runs: ChatDiagnosticsRuns | null | undefined, sessionWork: number): string[] {
  if (!runs) {
    return ['- Execution history: not gathered (this surface did not read the chat\'s runs — absent is NOT the same as "nothing ran")'];
  }
  if (runs.linkedRunnableTickets === 0 && runs.runs.length === 0) {
    return ['- Execution history: this snapshot shows zero linked runnable tickets and zero runs. Recent local work and ticket links may appear separately in the trace.'];
  }
  if (runs.runs.length === 0 && sessionWork > 0) {
    return [
      `- Execution history: self-served. The snapshot shows zero runs for ${runs.linkedRunnableTickets} linked runnable ticket(s). The trace records ${sessionWork} successful local work calls.`,
    ];
  }
  if (runs.runs.length === 0) {
    return [
      `- Execution history: ZERO runs against ${runs.linkedRunnableTickets} linked runnable ticket(s).`
        + ' No cloud agent has ever been dispatched for this chat — any code that changed was changed by the session itself.',
    ];
  }
  const out: string[] = [];
  out.push(
    `- Execution history (${runs.runs.length} run(s) over ${runs.linkedRunnableTickets} linked runnable ticket(s), newest first)`
      + ` · started by: ${runs.dispatchers.map((dsp) => `${dsp} (${dispatcherGloss(dsp)})`).join(', ')}`,
  );
  const executors = runs.executors ?? [];
  if (executors.length > 0) {
    out.push(`  - ran on: ${executors.map((e) => executorGloss(e)).join('; ')}`);
  }
  for (const run of runs.runs.slice(0, MAX_RUNS_LISTED)) {
    const who = run.agentName?.trim() || run.agentRef || 'no agent recorded';
    const ticket = `#${run.taskId}${run.taskTitle ? ` "${run.taskTitle}"` : ''}`;
    // `produced` is the run's own verdict on whether it left anything behind. A COMPLETED
    // run that produced nothing is the failure mode the autonomy breaker exists for, and
    // it reads as success everywhere that only prints the status.
    const produced = run.produced === true ? ' · produced output'
      : run.produced === false ? ' · produced NOTHING'
      : '';
    const failed = run.errorMessage ? ` · ${run.errorMessage}` : '';
    const where = run.hostName
      ? ` · on on-prem "${run.hostName}"`
      : run.executor ? ` · on ${run.executor}${run.sandbox ? ` (sandbox: ${run.sandbox})` : ''}` : ' · on ? (executor not recorded)';
    out.push(
      `  - run #${run.executionId} · ${who} · ${ticket} · ${run.status}${produced}${where}`
        + ` · by ${run.submittedBy}${run.source ? ` via ${run.source}` : ''}`
        + ` · ${shortTime(run.createdAt)}${run.completedAt ? ` → ${shortTime(run.completedAt)}` : ''}${failed}`,
    );
  }
  if (runs.runs.length > MAX_RUNS_LISTED) {
    out.push(`  - …and ${runs.runs.length - MAX_RUNS_LISTED} earlier run(s) not listed.`);
  }
  return out;
}

function usd(n: number): string {
  return String.fromCharCode(36) + n.toFixed(n >= 1 ? 2 : 4);
}


/** This chat's dollar rollup, or null when the host had none to pass. */
export function formatChatSpend(spend: SpendSavingsSummary | null | undefined): string | null {
  if (!spend?.spend) return null;
  const s = spend.spend;
  const saved = spend.saved;
  const savedBit = saved && (saved.measuredUsd > 0 || saved.estimatedUsd > 0)
    ? ` · saved ${usd(saved.measuredUsd)} measured / ${usd(saved.estimatedUsd)} estimated (${saved.tokensSaved.toLocaleString('en-US')} tok)`
    : '';
  const unpriced = s.unpricedTokens > 0
    ? ` · ${s.unpricedTokens.toLocaleString('en-US')} tok unpriced`
    : '';
  return (
    `- This chat's cost: platform ${usd(s.platformUsd)} · your key ${usd(s.yourKeyUsd)} · total ${usd(s.totalUsd)}`
    + ` · ${s.promptTokens.toLocaleString('en-US')} prompt + ${s.completionTokens.toLocaleString('en-US')} completion tok`
    + ` · ${s.requests} request(s)${unpriced}${savedBit}`
  );
}

/** Linked tickets itemised in the copied report; the count line and Signals cover the rest. */
const MAX_LISTED_LINKED_TICKETS = 10;

/**
 * Render the diagnostics block as Markdown lines (no trailing blank line). Every field
 * is best-effort: an absent value is shown as "unknown"/"none" rather than omitted, so
 * the reader can tell "not gathered" from "genuinely empty".
 */
export function formatChatDiagnostics(d: ChatDiagnosticsData): string[] {
  const lines: string[] = ['## Chat diagnostics'];
  // Named as the CONVERSATION's runtime, not just "surface". The report now also states
  // where each dispatched RUN executed (the Execution history's `ran on:` line), and the
  // two are different machines answering different questions: this one is where the chat
  // turn itself ran, which is the browser on the web and the extension host in the VSIX.
  if (d.surface) lines.push(`- Surface: ${d.surface} (where this CONVERSATION runs; where each dispatched RUN ran is under Execution history)`);
  // FIRST, deliberately: every other number below is only meaningful once you know
  // which build produced them.
  if (d.versions && (d.versions.ui || d.versions.api || d.versions.uiBuildId)) {
    // The build id rides the UI version, never a separate line: they answer one
    // question ("which client produced this?") and split lines get quoted apart.
    const buildId = d.versions.uiBuildId;
    // Named CLIENT, not "UI". The version and hash are the EXTENSION HOST's — the half
    // that runs the tools — and calling it "UI" invited the reading that it described
    // the panel instead, which is exactly how a report of a tool failure could not be
    // matched against the build that fixed it.
    const client = `${d.versions.ui ?? 'unknown'}${buildId ? `+${buildId}` : ''}`
      + (d.versions.uiBuiltAt && d.versions.uiBuiltAt !== 'dev' ? ` (built ${d.versions.uiBuiltAt})` : '');
    lines.push(`- Versions: client ${client} · API ${d.versions.api ?? 'unknown'}`);
    if (buildId === 'dev') {
      lines.push(
        '  - ⚠️ Client build id is "dev" — this capture did NOT come from a packaged build, so its behaviour may not match any released artifact.',
      );
    } else if (d.versions.ui && !buildId) {
      lines.push(
        '  - ⚠️ No client build id — this client does not stamp one, so a rebuild carrying the SAME version is indistinguishable from the build it replaced. "Is the fix in?" cannot be answered from this report.',
      );
    }
    // The two halves, stated separately. A surface that bundles its panel with its host
    // ships them at one age — but only SAYING so makes "the reported version describes
    // the half that was not running the code" a claim a reader can check.
    const webviewId = d.versions.webviewBuildId;
    if (webviewId) {
      const built = d.versions.webviewBuiltAt && d.versions.webviewBuiltAt !== 'dev'
        ? ` (built ${d.versions.webviewBuiltAt})`
        : '';
      lines.push(`  - Webview bundle: ${webviewId}${built}`);
      if (buildId && buildId !== 'dev' && webviewId !== buildId) {
        lines.push(
          '  - ⚠️ The extension host and the webview were built from DIFFERENT source — this install is not one artifact, so a fix present in one half may be absent from the other. Reinstall the packaged extension before trusting either version above.',
        );
      }
    }
    if (d.versions.posixShell) lines.push(`  - ${d.versions.posixShell}`);
  }
  lines.push(`- Chat: ${d.chatTitle?.trim() ? `"${d.chatTitle.trim()}"` : 'Untitled'}${d.chatId != null ? ` (#${d.chatId})` : ''}${d.chatVisibility ? ` · ${d.chatVisibility}` : ''}`);
  // Directly under the chat line, because it qualifies everything below it: the same
  // trace reads as a healthy answer in `chat` and as an unfinished execution in `work`.
  if (d.mode) lines.push(`- Mode: ${d.mode}`);
  // The ship policy decides what the ship contract below means: under `leave_uncommitted`
  // (a setting, a sub-agent, or a publish hold) commits/pushes are REFUSED on purpose, so
  // the run ending uncommitted is correct.
  if (d.shipPolicy) {
    const sp = d.shipPolicy;
    lines.push(`- Ship policy: ${sp.mode} (source: ${sp.source})${sp.mode === 'leave_uncommitted' ? ' — commit/push/PR calls are refused by policy, so uncommitted changes are expected' : ''}`);
    if (sp.hold) {
      lines.push(`  - Publish hold: ON (set by user message #${sp.hold.messageNumber}: "${sp.hold.text.slice(0, 120)}") — lifted only when the user explicitly asks to ship`);
    }
  }
  // A pending question is the one state that makes a FINISHED run still need the human:
  // the run settled terminally on an `ask_user`, so the chat is blocked on a decision.
  // Printed right after the hold because both invert the "the run ended, so it's done"
  // reading. Absent means not gathered; an empty list means genuinely none pending.
  if (d.pendingQuestions != null) {
    if (d.pendingQuestions.length === 0) {
      lines.push('- Questions pending: none');
    } else {
      lines.push(`- Questions pending (${d.pendingQuestions.length}):`);
      for (const q of d.pendingQuestions) {
        lines.push(`  - ${q.text.slice(0, 240)}`);
      }
    }
  }
  // Directly under the chat too: this report is a trimmed view, and the count plus the
  // location is how a reader gets from it to the whole conversation.
  if (d.history) {
    lines.push(
      `- History (loaded): ${d.history.messages} message(s) · ${d.history.steps} run step(s)`
        + ` · full dialogue: ${d.history.location ?? 'not reported by this surface'}`,
    );
    if (d.history.steps === 0 && d.history.traceSteps) {
      lines.push(`- Run trace: ${d.history.traceSteps} event(s) available outside the loaded history rows.`);
    }
  }
  lines.push(`- Chat's project: ${fmtProject(d.projectId, d.projectName)}`);
  // ALWAYS printed, even when it matches (or is absent). Printing it only on a mismatch
  // is what made "nothing selected" and "selected but unadopted" indistinguishable.
  lines.push(
    `- Panel's selected project: ${fmtProject(d.selectedProjectId, d.selectedProjectName)}`
      + (d.selectedProjectId != null && d.selectedProjectId === d.projectId ? " (same as the chat's)" : ''),
  );
  lines.push(`- Tenant: ${d.tenantId != null ? `#${d.tenantId}` : 'unknown'} · User: ${d.userId ?? 'unknown'}`);
  // Printed only when gathered: an absent line means "not gathered", never "no workspace
  // selection". A MISMATCH with the line above is the exact cause of a 403 "Project
  // belongs to a different workspace" on every platform write — a parked re-scope handed
  // back another tenant's token while the workspace selection still points elsewhere.
  if (d.workspacePark) {
    lines.push(workspaceParkLine(d.workspacePark));
  } else if (d.workspaceTenantId != null) {
    const same = `${d.workspaceTenantId}` === `${d.tenantId}`;
    lines.push(`- Workspace tenant (selected): #${d.workspaceTenantId}${same ? ' (same as the token tenant)' : ' — MISMATCH: platform writes will 403 against this workspace'}`);
  }
  // Printed only when known: an absent line means "not gathered", never "no role".
  // Every mutating built-in tool is gated at ≥ developer, so a `contributor` here is
  // the likely cause of a run whose failed steps are all HTTP 403 role refusals.
  if (d.role != null && d.role.trim() !== '') {
    lines.push(`- Workspace role: ${d.role}`);
  }

  // Account: plan, billing, quota and model entitlement. Rendered BEFORE the Evermind
  // block because it explains a whole class of "the model is dumb / it stopped
  // answering" reports that have nothing to do with wiring — a free, card-less tenant
  // out of tokens looks exactly like a broken install until these numbers are stated.
  const acct = d.account;
  if (acct) {
    lines.push(
      `- Plan: ${acct.plan ?? 'unknown'}`
        + ` · billing ${acct.billingStatus ?? 'none'}${acct.billingStatus === 'none' || acct.billingStatus == null ? ' (no payment method on file)' : ''}`
        + `${acct.canUsePremiumModels != null ? ` · premium models ${acct.canUsePremiumModels ? 'entitled' : 'NOT entitled'}` : ''}`,
    );
    lines.push(
      `- Model: ${acct.model ?? 'auto (gateway routes per turn)'}`
        + `${acct.modelFunding ? ` · funded by ${acct.modelFunding}` : ''}`
        + `${acct.planModelCount != null ? ` · ${acct.planModelCount} models in plan pool` : ''}`
        + ` · BYO accounts: ${acct.byoProviders?.length ? acct.byoProviders.join(', ') : 'none'}`,
    );
    if (acct.failoverPolicy) lines.push(`- Model failover: ${acct.failoverPolicy}`);
    const meters = acct.meters ?? [];
    if (meters.length) {
      lines.push(`- Usage this period${acct.periodStart ? ` (since ${acct.periodStart}` : ''}${acct.resetsAt ? `${acct.periodStart ? ', ' : ' ('}resets ${acct.resetsAt})` : acct.periodStart ? ')' : ''}:`);
      for (const m of meters) lines.push(`  - ${fmtMeter(m)}`);
    } else {
      lines.push('- Usage this period: not available (consumption snapshot unavailable)');
    }
    if (acct.extensionVersion || acct.baseUrl) {
      lines.push(`- Client: ${acct.extensionVersion ? `v${acct.extensionVersion}` : 'unknown version'}${acct.baseUrl ? ` → ${acct.baseUrl}` : ''}`);
    }
  } else {
    lines.push('- Plan / usage: not gathered (account snapshot unavailable — signed out, or the consumption endpoint failed)');
  }

  const spendLine = formatChatSpend(d.spend);
  lines.push(spendLine ?? "- This chat's cost: not on this chat row (no spend rollup — dollars are not the plan meters above)");

  // Tool availability — the difference between "the model chose not to act" and
  // "the model COULD not act". A zero here explains any number of turns that end
  // in "I don't have that data".
  const tools = d.tools;
  if (tools) {
    // REGISTERED vs ADVERTISED are different numbers and conflating them misreads
    // the fix: the whole catalog stays registered, but only a relevance-selected
    // subset is sent per turn (~300 definitions is past the point where most
    // providers reliably emit any tool call).
    //
    // This used to report the CEILING (`up to 64 advertised`) computed from the
    // registry size alone, while the Diagnostics block directly below reported the
    // MEASURED range off the same run's trace — one report, two answers to one
    // question, and the ceiling was the answer that could never be wrong-looking
    // enough to investigate. It now states what was actually sent, and says so
    // plainly when nothing has been measured yet rather than inventing a bound.
    lines.push(
      `- Tools available to the model: ${tools.count} registered`
        + formatAdvertised(tools, DEFAULT_TOOL_LIMIT)
        + `${tools.loading ? ' (catalog still loading)' : ''}`
        + `${tools.error ? ` · catalog error: ${tools.error}` : ''}`,
    );
  } else {
    // NEVER omit this line. A silently absent tool count is indistinguishable from a
    // healthy one, and that is precisely how a surface that forgot to gather it went
    // unnoticed: the VSIX report read clean while the model had no tools to call.
    lines.push('- Tools available to the model: not gathered (this surface did not report its tool registry — a zero here is invisible, so treat any "announced a tool call and stopped" turn as unexplained)');
  }

  const ev = d.evermind;
  if (ev) {
    lines.push(
      `- Evermind (chat's project): v${ev.version} · ${ev.mode}`
        + `${ev.inferenceEnabled != null ? ` · inference ${ev.inferenceEnabled ? 'on' : 'off'}` : ''}`
        + ` · teacher ${ev.teacherModel ? ev.teacherModel : 'none'}`
        + `${ev.contributions != null ? ` · Learned ${ev.contributions}` : ''}`
        + `${ev.pending != null ? ` · Queued ${ev.pending}` : ''}`
        + ` · Last learned ${ev.lastLearnedAt ? ev.lastLearnedAt : 'never'}`,
    );
  } else {
    lines.push(`- Evermind (chat's project): not resolved (no project, or head unavailable)`);
  }

  if (d.lastLearn) {
    lines.push(
      `- Last turn learn gate: learned=${d.lastLearn.learned}`
        + ` · reported v${d.lastLearn.version}`
        + `${d.lastLearn.reason ? ` · reason=${d.lastLearn.reason}` : ''}`,
    );
  } else {
    lines.push('- Last turn learn gate: unknown (no assistant turn carried a learn outcome)');
  }

  // NAME first, ref in brackets. The ref still has to be here — it is what
  // `chats.dispatch_agent` takes and what an execution row records — but a report whose
  // roster line is three uuids cannot tell its reader who is on the work, which was the
  // whole reason to print the line.
  const agents = d.agents ?? [];
  lines.push(
    `- Agents in chat (${agents.length})`
      + (agents.length
        ? ': ' + agents.map((a) => {
            const name = a.name?.trim();
            const kind = a.builtinKind ? `, built-in ${a.builtinKind}` : '';
            return name && name !== a.agentRef
              ? `${name} [${a.agentRef}] (${a.role}${kind})`
              : `${a.agentRef} (${a.role}${kind})`;
          }).join(', ')
        : ''),
  );

  const tickets = d.tickets ?? [];
  if (tickets.length) {
    lines.push(`- Linked tickets (${tickets.length}):`);
    for (const tk of tickets.slice(0, MAX_LISTED_LINKED_TICKETS)) {
      lines.push(`  - ${tk.kind} #${tk.ref}${tk.label ? ` "${tk.label}"` : ''}${tk.linkType || tk.status ? ` [${[tk.linkType, tk.status].filter(Boolean).join(', ')}]` : ''}`);
    }
    if (tickets.length > MAX_LISTED_LINKED_TICKETS) {
      lines.push(`  - …and ${tickets.length - MAX_LISTED_LINKED_TICKETS} more linked ticket(s)`);
    }
  } else {
    lines.push(d.ticketSnapshotAvailable === false
      ? '- Linked tickets: snapshot unavailable.'
      : '- Linked tickets (0 in this snapshot)');
  }
  for (const receipt of d.ticketLinksOutsideSnapshot ?? []) {
    lines.push(`- Run trace: link recorded for ticket #${receipt.ticketId} on chat #${receipt.chatId}. The ticket is absent from the linked-ticket snapshot.`);
  }

  lines.push(...runHistoryLines(d.runs, d.sessionWork ?? 0));
  if ((d.sessionWork ?? 0) > 0) {
    lines.push(d.sessionShipped
      ? '- Delivery evidence: the trace confirms a push to the base branch.'
      : '- Delivery evidence: local work recorded. A push to the base branch is unverified.');
  }

  const signals = diagnosticsSignals(d);
  if (signals.length) {
    lines.push('', '### Signals');
    for (const s of signals) lines.push(`- ${s}`);
  }
  return lines;
}
