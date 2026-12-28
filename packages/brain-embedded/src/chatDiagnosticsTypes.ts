/**
 * The data shapes of the "Copy diagnostics" report (split out of `chatDiagnostics.ts`, which re-exports every name here).
 * Types only — no behaviour.
 */
import type { SpendSavingsSummary } from './spendSavings';
import type { ChatDiagnosticsWorkspacePark } from './workspaceParkDiagnostics';
import type { ShipMode, ShipPolicySource } from '@builderforce/agent-tools/run-guards';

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
