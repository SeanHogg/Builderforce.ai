import type { ReactNode } from 'react';
import type { AgentArea } from '@builderforce/agent-world/identity';

/**
 * Shared types for the ChatTicketsPanel — the chat↔ticket surface rendered
 * identically on the web app and inside the VS Code webview. The panel is
 * presentational + self-managing; each host injects a {@link ChatTicketsAdapter}
 * (its own REST calls) and a {@link ChatTicketsLabels} bundle (its own i18n).
 */

/** The work-item kinds a chat can be tied to (planning spine + roadmap + spec + gap +
 *  the two team ceremonies). Mirrors `TICKET_KINDS` in the api's ChatTicketService. */
export type TicketKind = 'portfolio' | 'objective' | 'initiative' | 'roadmap' | 'spec' | 'epic' | 'gap' | 'task' | 'retro' | 'poker';
export const TICKET_KINDS: TicketKind[] = ['task', 'epic', 'gap', 'objective', 'initiative', 'portfolio', 'roadmap', 'spec', 'retro', 'poker'];
/**
 * Only these kinds are RUNNABLE — a board ticket an agent can be dispatched to execute.
 *
 * The ceremonies are deliberately absent, and that is the whole distinction between
 * "linkable" and "runnable": a retrospective and an estimation session are work a TEAM
 * performs together, so a chat can be tied to one and its progress read back, but there
 * is nothing for a single agent to go and do. Offering "run an agent on this retro"
 * would be a control that cannot mean anything.
 */
export const RUNNABLE_KINDS: TicketKind[] = ['task', 'epic', 'gap'];

export type LinkType = 'linked' | 'created';

/**
 * The work item a ticket hangs UNDER — the epic a task belongs to, or the epic a
 * sub-epic sits beneath. Mirrors `TicketParent` in the api's ChatTicketService.
 */
export interface TicketParentVM {
  kind: TicketKind;
  ref: string;
  /** The parent's title, as the rail renders it ("↳ in Advisor Platform"). */
  label: string;
}

/** A chat↔ticket link with a live health summary. */
export interface TicketLinkVM {
  linkId: number;
  kind: TicketKind;
  ref: string;
  label: string;
  status: string;
  /**
   * 0–100 completion percentage for the linked work item.
   *
   * `progressPct === 100` is the authoritative completion signal: it is emitted
   * ONLY once the work item is CLOSED, for every kind, each closed by its own status
   * words (agent-loop `TICKET_CLOSED_STATES`: a task lane at done, a spec at complete,
   * a roadmap item at shipped, an initiative at completed, an objective at achieved, a
   * ceremony at completed …). Only a closed ticket may emit 100, and a closed ticket
   * always does — an open epic whose children are all done (`done === total`), or an
   * initiative still `active` with every child done, reads 75 (the claimed-complete
   * rung), and an epic closed with 3 of 5 children done reads 100. It
   * is never reported before completion, and a value approaching 100 (e.g. 99) does
   * NOT mean done — only an exact 100 does. Health is derived live on every read,
   * so 100 is an idempotent terminal state (reported on every subsequent read),
   * not a one-shot event delivered exactly once.
   */
  progressPct: number;
  done: number;
  total: number;
  exists: boolean;
  linkType: LinkType;
  /**
   * The work item this ticket belongs to, when the server resolved one. Present for
   * the task-tier kinds (task/epic/gap) that hang off a parent; absent for a
   * top-level item, an orphan whose parent is gone, and for every other tier.
   *
   * Without it a chat that spawned an epic, three child epics and their tasks
   * rendered them as one indistinguishable run of "EPIC · BACKLOG · SPAWNED HERE"
   * chips — the hierarchy the conversation had just created was invisible.
   */
  parent?: TicketParentVM;
}

/** A chat that references a ticket (a lineage row). */
export interface LineageVM {
  chatId: number;
  title: string;
  linkType: LinkType;
  isArchived: boolean;
}

/** An agent invited into the chat. */
/** A live sub-agent working in the chat — a run one of its agents spawned. */
export interface ChatSubagentVM {
  /** Stable while it runs (the host's run key). */
  key: string;
  /** How it is addressed, e.g. `a3`. */
  handle: string;
  name: string;
  /** Its slice of the work. */
  label: string;
  /** Who spawned it. */
  owner: string;
}

export interface ChatAgentVM {
  id: string;
  agentRef: string;
  role: string;
  /**
   * The name a human knows this agent by, resolved server-side.
   *
   * Optional only for the wire: a client can be talking to an API that predates it, and
   * `undefined` there must degrade to the old pool lookup rather than render blank.
   * Every surface that prints an agent reads this first — before it existed, the
   * diagnostics report and the Work directive both printed raw uuids because neither
   * had the browser-side agent pool the picker was cross-referencing.
   */
  name?: string;
  /** `ide_agents.builtin_kind` — 'manager' | 'validator' | … ; null for a user agent. */
  builtinKind?: string | null;
  /** The area the workspace gave it, which decides its colour. */
  area?: AgentArea | null;
}

/**
 * One execution started against a ticket this chat links.
 *
 * Mirrors the API's `ChatRunRecord`. The field that matters most is `submittedBy`: it
 * names WHICH pathway started the run (`user:<id>` = a human pressed Run,
 * `system:lane-auto` = board autonomy, `system:coordinator` = the manager's pass), and
 * a chat whose runs were all started by autonomy was never actually driven from the
 * conversation — a distinction no other field can make.
 */
export interface ChatRunVM {
  executionId: number;
  taskId: number;
  taskTitle: string | null;
  agentRef: string | null;
  agentName: string | null;
  status: string;
  submittedBy: string;
  source: string;
  /**
   * WHERE it executed: 'container' (real shell + local clone) | 'durable' (shell-LESS,
   * git-API edits) | 'github_actions'. The two cloud executors differ in what the run was
   * CAPABLE of — only one can compile what it wrote — and nothing else in a transcript
   * distinguishes them.
   */
  executor: string | null;
  /** The on-prem machine this run was delivered to, when it was one. */
  hostId: number | null;
  hostName: string | null;
  produced: boolean | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

/** What has actually RUN for a chat, and how much there was to run. */
export interface ChatRunHistoryVM {
  linkedRunnableTickets: number;
  runs: ChatRunVM[];
  dispatchers: string[];
  /** Distinct executors across those runs ('container' | 'durable' | 'on-prem' | …). */
  executors: string[];
  /**
   * Live cloud sub-agents of this chat (`parent_execution_id` set, not yet settled).
   * Absent on a failed fetch — that is not the same as "none running".
   */
  subagents?: ChatSubagentVM[];
}

/** A human participant of the chat (shared access / audience, migration 0288). */
export interface ChatMemberVM {
  id: number;
  userId: string | null;
  name: string;
  email: string;
  /** 'active' (joined) | 'pending' (email invite, not yet an account). */
  status: string;
}

/** A selectable agent from the tenant pool. */
export interface AgentOptionVM {
  ref: string;
  name: string;
  meta: string;
  kind: string;
  /** The area the workspace gave it. */
  area?: AgentArea | null;
}

/** A pickable ticket for the link form. */
export interface TicketOptionVM {
  ref: string;
  label: string;
}

/** Another chat, for the merge picker. */
export interface ChatOptionVM {
  id: number;
  title: string;
  ticketCount?: number | null;
  ticketProgressPct?: number | null;
  /** Non-cancelled linked tickets below 100%. Absent (older server) = unknown. */
  ticketOpenCount?: number | null;
  /** Non-cancelled linked tickets at 100%. Absent (older server) = unknown. */
  ticketDoneCount?: number | null;
}

/** A pending human question associated with one of this chat's linked tasks. */
export interface ChatQuestionVM {
  id: string;
  description: string;
  taskId: number | null;
  createdAt?: string;
}

/**
 * Host-provided data access — the only coupling to a backend. The web app wires
 * this to its `brain.*` / `pmoApi` / `tasksApi` clients; the VS Code webview wires
 * it to its bearer-fetch REST client. Same panel, same endpoints, different host.
 */
export interface ChatTicketsAdapter {
  // A chat id is a server id (number) or a local chat's client id (string): a host that keeps the
  // rail's copy on the device answers either.
  listTickets(chatId: string | number): Promise<TicketLinkVM[]>;
  /**
   * The repo-relative paths the chat's OWN runs recorded changing, from the host's LOCAL
   * run-linked change-set records (G19) — the "Changes" pill's offline scope source. A host
   * that keeps this copy on the device answers with the platform denied; one that does not
   * (the web app's REST client) omits it, and the caller falls back to the server. `null`
   * when the host holds no local record of this chat.
   */
  chatChangedFiles?(chatId: string | number): Promise<string[] | null>;
  linkTicket(chatId: string | number, input: { kind: TicketKind; ref: string; linkType: LinkType }): Promise<void>;
  unlinkTicket(chatId: string | number, kind: TicketKind, ref: string): Promise<void>;
  listTicketChats(kind: TicketKind, ref: string): Promise<LineageVM[]>;
  consolidate(targetChatId: string | number, sourceChatIds: number[]): Promise<void>;
  listAgents(chatId: string | number): Promise<ChatAgentVM[]>;
  /**
   * Every run started against a ticket this chat links — the half of "is anything
   * happening?" that the ticket list cannot answer. Read by the diagnostics capture, so
   * a report can state what EXECUTED rather than only what was filed and who was invited.
   */
  listRuns(chatId: string | number): Promise<ChatRunHistoryVM>;
  inviteAgent(chatId: string | number, input: { agentRef: string; agentKind: string }): Promise<void>;
  removeAgent(chatId: string | number, assignmentId: string): Promise<void>;
  loadAgentPool(): Promise<AgentOptionVM[]>;
  /** Human participants of the chat (shared access, migration 0288). */
  listMembers(chatId: string | number): Promise<ChatMemberVM[]>;
  /** Invite a human by email; returns the resolution ('active' | 'pending'). */
  inviteMember(chatId: string | number, email: string): Promise<{ status: string }>;
  removeMember(chatId: string | number, memberId: number): Promise<void>;
  /** Server-side typeahead over ONE tier: up to N (ref,label) hits whose
   *  title/name/goal/key matches `query` (empty = newest first). Replaces the old
   *  "load EVERY ticket then filter in the DOM" — fast AND complete on a huge tenant. */
  searchTickets(kind: TicketKind, query: string, projectId: number | null): Promise<TicketOptionVM[]>;
  /**
   * Tag an agent to execute a runnable (task/epic) ticket. Returns whether a run
   * actually started + the agent's display name for the toast.
   *
   * `agentName` is null when the platform, not the caller, decided who runs — a
   * lifecycle-managed ticket dispatched on the operator's authority pins no agent,
   * because on such a board the assignee is the Coordinator and never an executor. The
   * toast already falls back to the requested agent's pool name, so a null is a display
   * decision, not a missing value; naming the requested agent as the RUNNER would be
   * the only wrong answer.
   *
   * `chatId` BINDS the run to the conversation that asked for it: the agent is
   * invited into the chat and the dispatch carries the chat, so the run narrates
   * there and is reachable from it. A dispatch without it runs invisibly — which
   * is precisely what the VS Code host's own copy of this adapter used to do.
   */
  runTicket(
    kind: TicketKind,
    ref: string,
    agentRef: string,
    chatId: string | number,
  ): Promise<{ started: boolean; agentName: string | null }>;
  /**
   * Whether this host currently permits DISPATCHING a run, and if not, why.
   *
   * Run dispatch is role-gated in the web app (`runtime.execute`) but this package
   * is surface-agnostic and also renders in the VS Code webview, where there is no
   * tenant-role context at all. So the capability is asked of the HOST rather than
   * computed here — it is the one thing the panel genuinely cannot know.
   *
   * OPTIONAL on purpose: a host that omits it (VS Code) is treated as permitted,
   * which preserves today's behaviour rather than silently disabling the button in
   * a surface that has no way to answer.
   *
   * `reason` is a host-LOCALIZED sentence rendered as the disabled control's
   * tooltip. Product rule: a gated control is disabled and explained, never hidden
   * — and never a button that looks live and throws on click.
   */
  canRunTicket?(): { allowed: boolean; reason?: string };
  /** Pending question/feedback requests for work linked to this chat. */
  listQuestions(chatId: string | number): Promise<ChatQuestionVM[]>;
  /** Deliver an answer and resume the waiting run. */
  answerQuestion(id: string, responseText: string): Promise<void>;
}

/** Every visible string. Parametric ones are functions the host localizes. */
export interface ChatTicketsLabels {
  none: string;
  spawned: string;
  run: string;
  /** Open the linked work item / artifact (board card, OKR, spec) in its own view. */
  open: string;
  lineage: string;
  unlink: string;
  pickAgent: string;
  lineageTitle: string;
  lineageEmpty: string;
  merged: string;
  runNoAgent: string;
  runFailed: string;
  link: string;
  agents: string;
  /** The info pill's word — opens the drawer showing the host's details (railHeader) in red. */
  info: string;
  merge: string;
  questions: string;
  noQuestions: string;
  answerPlaceholder: string;
  submitAnswer: string;
  answering: string;
  linkFailed: string;
  kindLabel: string;
  pickTicket: string;
  /** Placeholder for the ticket-picker search box. */
  searchTicket: string;
  /** Shown while a typeahead request is in flight. */
  searching: string;
  /** Shown when a search returns no tickets. */
  noMatches: string;
  /** Hint under a result list that hit the server cap — type to narrow. */
  refine: string;
  linkTypeLabel: string;
  linkTypeLinked: string;
  linkTypeCreated: string;
  linkAction: string;
  noAgents: string;
  removeAgent: string;
  inviteAgent: string;
  agentsHint: string;
  /** Beside a sub-agent's name; `{owner}` is the agent that spawned it. */
  subagentOf: string;
  people: string;
  noPeople: string;
  invitePerson: string;
  invitePersonHint: string;
  removePerson: string;
  inviteSent: string;
  invitePending: string;
  visibilityShared: string;
  visibilityLocked: string;
  lockHint: string;
  mergeHint: string;
  mergeNoOthers: string;
  /** Title on the collapsed ticket header — click to reveal the ring grid. */
  showTickets: string;
  /** Title on the expanded ticket header — click to collapse the ring grid. */
  hideTickets: string;
  /** Heading for the chat's ORIGINAL request — the user's first prompt, kept verbatim
   *  (migration 1245) so a linked ticket shows what the chat was actually asked for. */
  originalRequest: string;
  /** The request's accessible name / tooltip; `{text}` is the request itself. Parametric
   *  because it carries the user's own words, which must not be run through a word order
   *  the host's catalog cannot express. */
  originalRequestText: (text: string) => string;
  /** Accessible name of the ticket-grid sort control. */
  sortLabel: string;
  /** Incomplete (progress < 100%) first — the default. */
  sortOpen: string;
  /** Complete (100%) first. */
  sortDone: string;
  /** Alphabetical by title. */
  sortTitle: string;
  /** Original API / link order. */
  sortLinked: string;
  /** Checkbox that filters 100%-complete tickets out of the grid (on by default —
   *  a chat that accumulates many DONE chips keeps open work visible). */
  hideDone: string;
  /** Note in the grid when every linked ticket is 100% and the filter hid them all. */
  allDone: string;
  kind: Record<TicketKind, string>;
  ringAria: (label: string, pct: number) => string;
  /** The chip's parent line: which work item this ticket belongs to ("in Advisor
   *  Platform"). Parametric so a host localizes the preposition, not just the noun. */
  inParent: (parent: string) => string;
  /** N-linked-tickets count shown in the collapsible header. */
  ticketCount: (n: number) => string;
  /** Aria label for the collapsed header's overall-progress ring. */
  overallAria: (pct: number) => string;
  runStarted: (agent: string) => string;
  mergeAction: (n: number) => string;
  mergedN: (n: number) => string;
}

/** English defaults — the fallback for any key a host catalog lacks (see `chatTicketsLabelsFromBundle`). */
export const DEFAULT_CHAT_TICKETS_LABELS: ChatTicketsLabels = {
  none: 'No tickets linked yet.',
  spawned: 'spawned here',
  run: 'Run agent on ticket',
  open: 'Open',
  lineage: 'Chat lineage',
  unlink: 'Unlink',
  pickAgent: 'Run as agent…',
  lineageTitle: 'Chats for this ticket',
  lineageEmpty: 'No other chats reference this ticket.',
  merged: 'merged',
  runNoAgent: 'No agent could run this ticket — assign one first.',
  runFailed: 'Could not start the run.',
  link: 'Link ticket',
  agents: 'Agents',
  /** The info pill — opens the drawer with the host's sync/details line(s). */
  info: 'Info',
  merge: 'Merge',
  questions: 'Questions',
  noQuestions: 'No pending questions.',
  answerPlaceholder: 'Type your answer…',
  submitAnswer: 'Answer',
  answering: 'Sending…',
  linkFailed: 'Could not link — check the ticket exists.',
  kindLabel: 'Ticket type',
  pickTicket: 'Choose a ticket…',
  searchTicket: 'Search tickets…',
  searching: 'Searching…',
  noMatches: 'No matching tickets.',
  refine: 'Showing the top matches — type to narrow.',
  linkTypeLabel: 'Link type',
  linkTypeLinked: 'Linked',
  linkTypeCreated: 'Created from chat',
  linkAction: 'Link',
  noAgents: 'No agents in this chat yet.',
  removeAgent: 'Remove',
  inviteAgent: 'Invite an agent…',
  subagentOf: 'sub-agent of {owner}',
  agentsHint: 'Type @ in the message box to tag an invited agent — it replies in the chat and can act on the team\'s work — or run it on a linked task/epic above.',
  people: 'People',
  noPeople: 'No people invited yet.',
  invitePerson: 'Invite by email…',
  invitePersonHint: 'Invite a teammate to view and collaborate on this chat.',
  removePerson: 'Remove',
  inviteSent: 'Invitation sent.',
  invitePending: 'Invite sent — they will join when they sign in.',
  visibilityShared: 'Shared',
  visibilityLocked: 'Locked',
  lockHint: 'Shared chats are visible to the whole team; lock to keep this chat to its members only.',
  mergeHint: 'Merge other chats into this one. Their messages, tickets and agents move here; the sources are archived.',
  mergeNoOthers: 'No other chats to merge.',
  showTickets: 'Show linked tickets',
  hideTickets: 'Hide linked tickets',
  originalRequest: 'Original request',
  originalRequestText: (text) => `Original request: ${text}`,
  sortLabel: 'Sort tickets',
  sortOpen: 'Incomplete first',
  sortDone: 'Complete first',
  sortTitle: 'Title',
  sortLinked: 'Linked order',
  hideDone: 'Hide done',
  allDone: 'All linked tickets are done.',
  kind: { task: 'Task', epic: 'Epic', gap: 'Gap', objective: 'Objective', initiative: 'Initiative', portfolio: 'Portfolio', roadmap: 'Roadmap', spec: 'Spec', retro: 'Retrospective', poker: 'Planning poker' },
  ringAria: (label, pct) => `${label}: ${pct}% done`,
  inParent: (parent) => `in ${parent}`,
  ticketCount: (n) => `${n} ticket${n === 1 ? '' : 's'}`,
  overallAria: (pct) => `Overall progress: ${pct}% done`,
  runStarted: (agent) => `Started ${agent} on the ticket.`,
  mergeAction: (n) => `Merge ${n} here`,
  mergedN: (n) => `Merged ${n} chat(s).`,
};

/**
 * A host-registered pill in the ChatTicketsPanel's action row (beside Link ticket ·
 * Agents · People · Merge), with the drawer it opens. This is how a host adds a
 * rail-level signal of its OWN — the VS Code webview's "Changes (N)" for uncommitted
 * edits, say — without the shared panel growing a branch per host. Registry DATA, not
 * a prop-drilled boolean: a host passes the extension only while it has something to
 * show (the panel renders whatever list it is handed), and the panel owns which one
 * drawer is open, exactly as for its built-in pills.
 */
export interface ChatTicketsExtension {
  /** Stable key — the open-drawer identity. Must not collide with the built-in pills. */
  key: string;
  /** Leading icon — an inline SVG element (never an emoji), sized to the pill's text. */
  icon?: ReactNode;
  /** The pill's word. */
  label: string;
  /** Appended as ` (N)` when > 0, like Agents/People. */
  count?: number;
  /** Tooltip / accessible name; defaults to the label. */
  title?: string;
  /** The drawer body, rendered inside the rail's standard drawer chrome when open. */
  render: () => import('react').ReactNode;
}

// Evidence re-verification: busts the verify cache (content-hash key) so the pre-push
// gate re-runs checks against the repaired install instead of replaying a stale record.
