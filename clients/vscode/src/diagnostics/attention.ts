import * as vscode from "vscode";
import { BfAttention, BfAttentionManager, BfAttentionState, getAttention } from "../bfApi";
import { getSelectedProject } from "../project/projectState";
import { createRefreshCoalescer } from "../shared/refreshCoalescer";
import { createBackgroundRequestBudget } from "../platform/backgroundRequestBudget";
import { allowsBackgroundPlatformRequests, platformPolicy, platformPolicyResolved } from "../platform/platformPolicy";

/**
 * The extension's single source of truth for cross-surface "what's live / what
 * needs me" state. One poller fetches `GET /api/runtime/attention` and every tree
 * (Sessions, Projects & Tasks) reads the SAME map via {@link attentionFor}, so a
 * session's status stays in lockstep with the web app and the board — switching
 * sessions in the editor never changes whether the agent keeps executing.
 *
 * States (see bfApi): `running` (actively executing) and `awaiting_input` (paused
 * on ask_human — a person must answer). The visual mapping lives here too
 * ({@link attentionIcon} / {@link attentionDescriptionPrefix}) so both trees agree.
 */

const emptyAttention: BfAttention = { tasks: {}, chats: {}, counts: { running: 0, awaiting: 0 }, manager: { lastRunAt: null, recentlyActive: false } };
let current: BfAttention = emptyAttention;

/** The AI Manager's cadence from the latest poll (tenant-wide / selected project) —
 *  drives the ambient "Manager active / last managed" status bar item. */
export function managerAttention(): BfAttentionManager {
  return current.manager ?? { lastRunAt: null, recentlyActive: false };
}

/**
 * Webview-local run overlay. The in-editor Brain's agent loop runs INSIDE the
 * webview (it streams straight to the gateway), so the server-side attention
 * endpoint never sees it — a chat you kick off in the editor and then switch away
 * from keeps executing but wouldn't otherwise light up in the Sessions tree. The
 * Brain webview reports which of its chats are executing / paused on a confirm via
 * {@link setLocalChatRuns}, and {@link attentionFor} merges them, so those chats
 * get the same live indicators as server-tracked (cloud / on-prem) runs. Keyed by
 * chat id; `awaiting_input` = paused on a human confirm (the actionable state).
 *
 * Keyed BY SOURCE (one entry per open Brain panel): with `sessionTabs:perSession`
 * several panels are live at once and each reports only ITS OWN chat, so a single
 * shared map would let the last reporter erase every other panel's runs. Each
 * panel owns its own bucket and {@link attentionFor} merges across all of them.
 *
 * TWO id spaces (PRD 36). A run is keyed by its LOCAL chat id — what the panel's own
 * tab reads ({@link editorChatState}). The server attention map and the Sessions tree
 * are keyed by SERVER chat id, so a bucket also carries each local chat's bound server
 * id, and {@link attentionFor} matches on that; an unbound chat has no server row.
 */
interface LocalRunBucket {
  states: Map<number, BfAttentionState>;
  /** Local chat id → its bound server chat id. */
  serverIds: ReadonlyMap<number, number>;
}
const localBySource = new Map<string, LocalRunBucket>();
const _onLocalRunsChange = new vscode.EventEmitter<void>();
/** Fires when the webview-local run set changes (subscribe to repaint the trees). */
export const onLocalRunsChange = _onLocalRunsChange.event;

/** Pick the most attention-worthy of several states (a needed answer beats a
 *  running loop, which beats idle). Shared so server + local states merge one way. */
function strongestState(...states: Array<BfAttentionState | undefined>): BfAttentionState | undefined {
  if (states.includes("awaiting_input")) return "awaiting_input";
  if (states.includes("running")) return "running";
  return undefined;
}

/** Replace ONE source's editor-local run set (LOCAL chat ids the host-owned Brain loop
 *  is running / paused on — runs the server cannot see — and each one's bound server
 *  chat id). Pass an empty set to retire a source. Fires {@link onLocalRunsChange} only
 *  when that source's set changes. */
export function setLocalChatRuns(
  sourceId: string,
  runs: { running: number[]; awaiting: number[] },
  serverIds: ReadonlyMap<number, number> = new Map(),
): void {
  const next = new Map<number, BfAttentionState>();
  for (const id of runs.running) next.set(id, "running");
  // Awaiting wins over running for the same id — it's the state the user must act on.
  for (const id of runs.awaiting) next.set(id, "awaiting_input");
  const prev = localBySource.get(sourceId);
  const same = (a: ReadonlyMap<number, unknown>, b: ReadonlyMap<number, unknown> | undefined) =>
    a.size === (b?.size ?? 0) && [...a].every(([k, v]) => b?.get(k) === v);
  if (same(next, prev?.states) && same(serverIds, prev?.serverIds)) return;
  // An empty report retires the bucket outright, so a closed panel leaves nothing behind.
  if (next.size === 0) localBySource.delete(sourceId);
  else localBySource.set(sourceId, { states: next, serverIds });
  _onLocalRunsChange.fire();
}

/** The strongest editor-local run state of a LOCAL chat — the panel's own tab. */
export function editorChatState(localId: number): BfAttentionState | undefined {
  let out: BfAttentionState | undefined;
  for (const bucket of localBySource.values()) out = strongestState(out, bucket.states.get(localId));
  return out;
}

/** The strongest editor-local run state of the local chats bound to a SERVER chat. */
function localStateOfServerChat(serverId: number): BfAttentionState | undefined {
  let out: BfAttentionState | undefined;
  for (const bucket of localBySource.values()) {
    for (const [localId, state] of bucket.states) {
      if (bucket.serverIds.get(localId) === serverId) out = strongestState(out, state);
    }
  }
  return out;
}

/** The live state of a task or SERVER Brain chat, or undefined when idle. Merges the
 *  server attention map with the editor-local run overlay (chats only). */
export function attentionFor(kind: "task" | "chat", id: number): BfAttentionState | undefined {
  const server = (kind === "task" ? current.tasks[id] : current.chats[id])?.state;
  const local = kind === "chat" ? localStateOfServerChat(id) : undefined;
  return strongestState(server, local);
}

/** The pending-question approval id for a task, when it is awaiting an answer
 *  (lets a row deep-link the human straight to the question). */
export function attentionApprovalId(kind: "task" | "chat", id: number): string | undefined {
  const item = kind === "task" ? current.tasks[id] : current.chats[id];
  return item?.approvalId;
}

/** Colored status icon for a live row. `running` → blue spinner; `awaiting_input`
 *  → amber unresolved-comment (matches the Inbox's pending-question glyph). */
export function attentionIcon(state: BfAttentionState): vscode.ThemeIcon {
  return state === "awaiting_input"
    ? new vscode.ThemeIcon("comment-unresolved", new vscode.ThemeColor("list.warningForeground"))
    : new vscode.ThemeIcon("loading~spin", new vscode.ThemeColor("charts.blue"));
}

/** A short description-prefix glyph so the state still reads without colour
 *  (accessibility + when the status icon slot is taken by an avatar). `running`
 *  is conveyed by its spinner icon, so only `awaiting_input` gets a glyph. */
export function attentionDescriptionPrefix(state: BfAttentionState): string {
  return state === "awaiting_input" ? "❓ " : "";
}

/**
 * Title-prefix glyph for a per-session chat TAB. A `WebviewPanel.iconPath` takes only
 * a Uri — never a ThemeIcon — so a tab cannot host the tree's animated `loading~spin`
 * codicon. Running therefore needs its OWN glyph here, unlike
 * {@link attentionDescriptionPrefix} (whose row already carries the spinner icon).
 * Idle returns '' so the tab reads as just the chat title.
 */
export function sessionTabPrefix(state: BfAttentionState | undefined): string {
  return state === "awaiting_input" ? "❓ " : state === "running" ? "⏳ " : "";
}

/** Tab icon for a per-session chat panel — the static-PNG counterpart to
 *  {@link attentionIcon} (see {@link sessionTabPrefix} for why a tab can't use a
 *  ThemeIcon). Idle falls back to the extension's own mark. */
export function sessionTabIcon(extensionUri: vscode.Uri, state: BfAttentionState | undefined): vscode.Uri {
  const file =
    state === "awaiting_input" ? "session-question.png" : state === "running" ? "session-running.png" : "icon.png";
  return vscode.Uri.joinPath(extensionUri, "media", file);
}

/**
 * Adaptive poller for the attention map. Fast while anything is live, lazy when
 * idle, slower still while the window is not focused, and backing off after a
 * failed fetch — the trees are lightweight, and this is the only recurring signal
 * that makes them feel live (they otherwise repaint only on explicit refresh).
 * Fires {@link onDidChange} only when the map actually changes, so subscribers
 * (the trees) don't repaint every tick for nothing.
 */
export class AttentionPoller implements vscode.Disposable {
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;
  private readonly _onMeetingsChange = new vscode.EventEmitter<void>();
  /** A meeting went live or stopped being live since the poll before: whoever lists meetings reads them again. */
  readonly onMeetingsChange = this._onMeetingsChange.event;
  /** What the last answer said of the meetings. Kept while disconnected, so a change missed meanwhile still shows. */
  private meetingsSeen: string | undefined;

  private timer: ReturnType<typeof setTimeout> | null = null;
  private focusSub: vscode.Disposable | null = null;
  private stopPolicy: (() => void) | undefined;
  private ready = false;
  private connected = false;
  private epoch = 0;
  private disposed = false;
  private lastKey = "";
  /** Current wait after a failed fetch; 0 while the gateway answers. */
  private errorMs = 0;

  // Every tick is a request the platform has to serve. Timer ticks read the server's
  // CACHED snapshot; only an explicit refresh (a platform write, sign-in, coming back to
  // the window) asks for a fresh one — so an editor left open no longer keeps the
  // database awake. The cadences below are what "live enough" costs, not a guess.
  private static readonly FAST_MS = 10_000;
  private static readonly IDLE_MS = 60_000;
  /** Not focused, or focused but nobody has touched it lately (`WindowState.active`):
   *  nobody is reading the trees, so they can wait. */
  private static readonly BACKGROUND_MS = 5 * 60_000;
  /** A focus/activity change refreshes at most this often — `active` flips a lot. */
  private static readonly REFRESH_MIN_GAP_MS = 30_000;
  private lastFetchAt = 0;
  /** After a failed fetch: the first retry, and the ceiling the wait doubles up to
   *  — the same ladder `insights.ts` climbs down when its stream drops. */
  private static readonly ERROR_MIN_MS = 15_000;
  private static readonly ERROR_MAX_MS = 5 * 60_000;

  /** Fresh refetches collapse: an agent run's burst of platform writes each asks for
   *  one, and every one of them skips the server cache. */
  private static readonly REFRESH_WINDOW_MS = 2_000;
  private readonly budget = createBackgroundRequestBudget();
  private readonly fresh = createRefreshCoalescer(() => this.tick(true), AttentionPoller.REFRESH_WINDOW_MS);

  constructor(private readonly secrets: vscode.SecretStorage) {}

  start(): void {
    // Regaining focus is the moment a stale tree gets noticed — refetch right then,
    // and let the unfocused cadence take over again when the window is left.
    this.focusSub = vscode.window.onDidChangeWindowState((state) => {
      if (state.focused && state.active && Date.now() - this.lastFetchAt >= AttentionPoller.REFRESH_MIN_GAP_MS) {
        this.refresh();
      }
    });
    this.stopPolicy = platformPolicy().subscribe(() => this.applyPolicy());
    void platformPolicyResolved().then(() => {
      this.ready = true;
      this.applyPolicy();
    });
  }

  private applyPolicy(): void {
    if (this.disposed || !this.ready) return;
    const connected = allowsBackgroundPlatformRequests();
    if (this.connected === connected) return;
    this.connected = connected;
    this.epoch++;
    if (connected) {
      this.schedule(0);
      return;
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    current = emptyAttention;
    this.lastKey = "";
    this.errorMs = 0;
    this._onDidChange.fire();
  }

  /** Force a FRESH refetch (e.g. after a platform write or sign-in) — the one read
   *  that skips the server cache, because the caller knows state moved. Immediate when
   *  isolated; a burst inside the window becomes one trailing fetch. */
  refresh(): void {
    if (this.connected) this.fresh.request();
  }

  private async tick(fresh = false): Promise<void> {
    const allowed = () => !this.disposed && this.connected && allowsBackgroundPlatformRequests();
    const ran = await this.budget.run(allowed, AttentionPoller.REFRESH_WINDOW_MS, () => this.fetchAttention(fresh));
    if (!ran && allowed() && !this.timer) this.schedule(AttentionPoller.REFRESH_WINDOW_MS);
  }

  private async fetchAttention(fresh: boolean): Promise<void> {
    const epoch = this.epoch;
    const project = getSelectedProject();
    this.lastFetchAt = Date.now();
    const next = await getAttention(this.secrets, project?.id, fresh).catch(() => undefined);
    if (this.disposed || epoch !== this.epoch) return;

    if (!next) {
      // Unreachable (offline, a deploy, a dead session): keep the last map on the
      // trees and widen the wait. Polling a dead endpoint every eight seconds is
      // what this poller used to do for as long as the editor stayed open.
      this.errorMs = this.errorMs === 0
        ? AttentionPoller.ERROR_MIN_MS
        : Math.min(this.errorMs * 2, AttentionPoller.ERROR_MAX_MS);
      this.schedule(this.errorMs);
      return;
    }
    this.errorMs = 0;

    current = next;
    // Only repaint when the surfaced state changed — a stable key of every
    // live item so an unchanged poll costs zero tree work.
    const key = JSON.stringify({
      t: Object.entries(next.tasks).map(([k, v]) => `${k}:${v.state}:${v.approvalId ?? ""}`).sort(),
      c: Object.entries(next.chats).map(([k, v]) => `${k}:${v.state}:${v.approvalId ?? ""}`).sort(),
      // Include manager cadence so the status bar repaints when a pass lands / ages out.
      m: `${next.manager?.recentlyActive ? 1 : 0}:${next.manager?.lastRunAt ?? ""}`,
    });
    if (key !== this.lastKey) {
      this.lastKey = key;
      this._onDidChange.fire();
    }
    if (next.meetings !== undefined && next.meetings !== this.meetingsSeen) {
      const first = this.meetingsSeen === undefined;
      this.meetingsSeen = next.meetings;
      if (!first) this._onMeetingsChange.fire();
    }

    const live = next.counts.running + next.counts.awaiting > 0;
    const { focused, active } = vscode.window.state;
    const attended = focused && active;
    this.schedule(!attended ? AttentionPoller.BACKGROUND_MS : live ? AttentionPoller.FAST_MS : AttentionPoller.IDLE_MS);
  }

  private schedule(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, ms);
  }

  dispose(): void {
    this.disposed = true;
    this.fresh.dispose();
    if (this.timer) clearTimeout(this.timer);
    this.focusSub?.dispose();
    this.stopPolicy?.();
    this._onDidChange.dispose();
    this._onMeetingsChange.dispose();
  }
}
