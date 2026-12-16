/**
 * The input contract of {@link gatherChatDiagnostics} (split out of `gatherChatDiagnostics.ts`, which re-exports every name here):
 * what a host KNOWS (plain facts) and what it must READ (injected, best-effort readers).
 */

import type { SpendSavingsSummary } from './spendSavings';
import type { ChatDiagnosticsMeter, ChatDiagnosticsRuns } from './chatDiagnostics';
import type { ChatDiagnosticsWorkspacePark } from './workspaceParkDiagnostics';
import type { BrainTraceEvent } from './brainTriage';
import type { FailoverPolicy } from './failoverPolicy';

/** The `/api/consumption` snapshot, structurally — each host has its own named type
 *  for it, and they agree on exactly these fields. */
export interface ChatDiagnosticsPlanSnapshot {
  period: { start: string; resetsAt: string };
  plan: { effective: string; billingStatus: string };
  meters: ChatDiagnosticsMeter[];
  /** Every limit is lifted because the CALLER is a superadmin — not because the plan
   *  grants it. Optional: an older API does not send it. */
  limitsLiftedBySuperadmin?: boolean;
  /** Spent vs saved over the last 30 days. Optional: an older API does not send it. */
  spendSavings?: SpendSavingsSummary | null;
}

/** The `/llm/v1/models` surface, structurally — enough to classify funding and to
 *  count what the plan pool offers. */
export interface ChatDiagnosticsModelSurface {
  data?: Array<{ id?: string }>;
  byo?: { providers?: string[]; models?: Array<{ id?: string; vendor?: string }> };
  canUsePremiumModels?: boolean;
}

/** The `/api/projects/:id/evermind/contributions` head, structurally. */
export interface ChatDiagnosticsEvermindHead {
  version: number;
  mode: string;
  inferenceEnabled?: boolean;
  teacherModel?: string | null;
  contributions?: number;
  pending?: number;
  lastLearnedAt?: string | null;
}

/** The minimum of a message this needs: the last assistant turn's learn outcome.
 *  Structural on purpose so a host can pass its own message array unchanged. */
export interface ChatDiagnosticsMessageLike {
  role: string;
  evermindLearn?: { learned: boolean; version: number; reason?: string | null } | null;
  /** The turn's text — read to re-derive the publish hold from the PERSON's own words.
   *  Optional: a surface that cannot supply it simply reports no hold line. */
  content?: string | null;
  /** The persisted row's metadata (JSON string or object) — an injected user turn (`injectedTurn.ts`) is not the person's. */
  metadata?: unknown;
}

/**
 * Everything the report needs, split into what the host KNOWS and what it must READ.
 *
 * Every reader is optional and best-effort: an omitted one is simply "not gathered"
 * and a rejecting one degrades to null/[]. That is deliberate — a diagnostics capture
 * whose whole point is to explain a broken chat must never itself fail because one of
 * the endpoints it asks about is the broken one.
 */
export interface ChatDiagnosticsSources {
  /** Which surface produced the capture ('Web' | 'VS Code (VSIX)' | …). */
  surface: string;
  chatId?: number | null;
  chatTitle?: string | null;
  /** 'shared' | 'locked'. */
  chatVisibility?: string | null;
  /** The chat's MODE ('chat' | 'work') — what the run was obliged to do, which is what
   *  decides whether "planned it and stopped" is correct behaviour or a failed execution. */
  mode?: string | null;
  /** The CHAT's own project — what the learn gate keys on. */
  projectId?: number | null;
  projectName?: string | null;
  /** The project the surrounding UI currently has SELECTED — `null` when none is.
   *  Always reported, so "nothing selected" stays distinguishable from "selected but
   *  the chat never adopted it" (see `ChatDiagnosticsData.selectedProjectId`). */
  selectedProjectId?: number | null;
  /** Display name for {@link selectedProjectId}, when the host holds one. */
  selectedProjectName?: string | null;
  tenantId?: number | string | null;
  userId?: string | null;
  /** The tenant the surrounding UI currently ACTS AS (its selected workspace), when the
   *  surface tracks one — distinct from {@link tenantId}, which is decoded from the token's
   *  own claims. A mismatch between the two is what makes a platform write die with 403
   *  "Project belongs to a different workspace" (a parked re-scope hands back another
   *  tenant's token while the workspace selection still points elsewhere), so the report
   *  names both. Absent when the surface does not track a separate workspace selection. */
  workspaceTenantId?: number | string | null;
  /** Why the selected workspace is parked, when the host says so (see `workspaceParkDiagnostics.ts`).
   *  Absent when it is not parked — or when the surface does not track a workspace selection. */
  workspacePark?: ChatDiagnosticsWorkspacePark | null;
  /** The caller's workspace role, when the host already knows it (from its own stored
   *  tenant/token — NEVER a new read: a capture must add no round trips). */
  role?: string | null;
  /** The transcript — read for the newest assistant turn's learn outcome and the
   *  message/step counts. */
  messages?: readonly ChatDiagnosticsMessageLike[];
  /** Where the full dialogue is stored on this surface (a file path, a chat URL). */
  historyLocation?: string | null;
  /** This chat's dollar rollup (`BrainChat.spend`). Null when the server has none yet. */
  spend?: import('./spendSavings').SpendSavingsSummary | null;
  /** The live tool registry the conversation runs on, and why it might be short. */
  tools?: { count: number; error?: string | null; loading?: boolean };
  /** The run's trace, so the report states the tools the model was ACTUALLY handed
   *  per turn rather than a ceiling derived from the registry size. */
  trace?: readonly BrainTraceEvent[];
  /** The model pinned for this chat, or null when the gateway routes per turn. */
  model?: string | null;
  /** The model surface the pickers already loaded — reused, never re-fetched. */
  modelSurface?: ChatDiagnosticsModelSurface | null;
  /** The failover policy in force for the chat's model (PRD 51 D3, `failoverPolicyFor`); absent = not stated. */
  failoverPolicy?: FailoverPolicy | null;
  /** The build that produced the capture (extension version / web app version). */
  uiVersion?: string | null;
  /** Short SOURCE HASH of the client artifact — the identity `uiVersion` cannot carry
   *  (two artifacts can share a version and differ in code). `"dev"` when unbundled. */
  uiBuildId?: string | null;
  /** ISO timestamp the client artifact was built. */
  uiBuiltAt?: string | null;
  /** Source hash of the WEBVIEW bundle, when the surface ships one separately from its
   *  host. Both halves of the VS Code extension travel in one `.vsix`, so these match in
   *  a released install — a MISMATCH is the case that used to be invisible, and the one
   *  that made "is the host older than the version it reports?" unanswerable. */
  webviewBuildId?: string | null;
  webviewBuiltAt?: string | null;
  /** Whether this machine can run the POSIX git scripts (`git_sync_latest` / `undo` /
   *  `redo`). Absent on a surface with no local shell. */
  posixShell?: string | null;
  /** The gateway this surface is talking to. */
  baseUrl?: string | null;

  /** Resolve the chat project's NAME when the host does not already hold it (the two
   *  UI surfaces read it from a loaded project list; the headless probe has none).
   *  Wins over the static `projectName` above when it answers. */
  readProjectName?: () => Promise<string | null>;
  readAgents?: () => Promise<Array<{ agentRef: string; role: string; name?: string; builtinKind?: string | null }>>;
  readTickets?: () => Promise<Array<{ kind: string; ref: string; label?: string; linkType?: string; status?: string }>>;
  /**
   * The chat's EXECUTION HISTORY — what actually ran, and who started it.
   *
   * Optional, and its absence is reported as "not gathered" rather than "nothing ran":
   * those are opposite findings, and a surface that has not adopted the read must not
   * be able to assert the stronger one by omission.
   */
  readRuns?: () => Promise<ChatDiagnosticsRuns | null>;
  readEvermind?: () => Promise<ChatDiagnosticsEvermindHead | null>;
  readPlan?: () => Promise<ChatDiagnosticsPlanSnapshot | null>;
  /** Resolve the deployed API version — bounded + session-cached by
   *  `fetchApiVersionVia`, which every host reaches it through. */
  readApiVersion?: () => Promise<string | null>;
}
