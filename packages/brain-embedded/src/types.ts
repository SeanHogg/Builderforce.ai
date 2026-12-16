/**
 * Shared data shapes for the brain core. These define the contract the host
 * persistence adapter conforms to — they mirror the Builderforce `/api/brain`
 * payloads but are owned here so the package has no dependency on the app.
 */

import { parseSyncId } from '@builderforce/local-first';
import type { SpendSavingsSummary } from './spendSavings';

/**
 * A chat's VIEW KEY: the numeric id a chat is addressed by in this package (a local chat's
 * device-only key, or a server chat's own id). Not a LocalId (docs/specs/platform.md, Typed entity ids
 * §3); an alias only — no field is renamed.
 */
export type ViewKey = number;

/** The stored shape of a chat's methodology role state (PRD 49 §1.8); hints are artifact ids. */
export interface BrainChatPersona {
  role: string | null;
  lastRequest: string | null;
  hints: Record<string, string[]>;
}

/** A brain chat (conversation) record. */
export interface BrainChat {
  id: ViewKey;
  title: string;
  projectId: number | null;
  /** Where the chat was created (e.g. 'brainstorm' | 'ide' | 'project'). */
  origin?: string;
  /**
   * What this chat is MAKING — a capability id from the host's registry
   * ('document' | 'slides' | 'dataviz' | 'spreadsheet' | 'website' | 'design' |
   * 'mobile' | 'animation' | 'game3d'). Shapes the system prompt and the export
   * format. `null`/absent = no capability. Opaque here: the package stores and
   * forwards it, the host owns the catalogue.
   */
  capability?: string | null;
  /**
   * The user's FIRST prompt in this chat (migration 1245), kept as asked and shown
   * on the linked ticket so the origin text survives past the auto-title. Written once
   * by the first-turn seam. Absent/null on an older server and on any chat whose first
   * turn predates the capture — absence is a valid state, so hosts render nothing.
   */
  originalRequest?: string | null;
  /**
   * What this chat is FOR — `'chat'` (a conversation: read, reason, answer) or
   * `'work'` (an execution: create, staff and link the ticket, then dispatch an agent
   * to run it). Migration 0409. Absent on a host/server that predates the column;
   * {@link normalizeChatMode} resolves that to the default.
   */
  mode?: string | null;
  createdAt: string;
  updatedAt: string;
  /**
   * Linked-ticket rollup from GET /api/brain/chats. Present when the chat has
   * at least one linked work item; used by the conversation picker so a chat
   * that still has open tickets reads as `67% · title` instead of title-only.
   * Absent on older servers.
   */
  ticketCount?: number;
  ticketProgressPct?: number | null;
  /** Non-cancelled linked tickets below 100%. Absent on older servers (unknown, not 0). */
  ticketOpenCount?: number;
  /** Non-cancelled linked tickets at 100%. Absent on older servers (unknown, not 0). */
  ticketDoneCount?: number;
  /**
   * The per-chat Memory switch (1228): whether this conversation recalls from and
   * writes back to the project's memory. A property of the conversation, so every
   * surface reads one value. Absent on an older server ⇒ on (the column default).
   */
  memoryEnabled?: boolean;
  /**
   * Whether the conversation is ARCHIVED — hidden from the default chat list
   * (`GET /api/brain/chats` filters `is_archived = false`) and offered no Archive
   * action by the row menu, since there is nothing left to archive. Absent on an older
   * server ⇒ not archived (the column default), the same convention as
   * {@link BrainChat.memoryEnabled}. Set it back to `false` to restore the chat.
   */
  isArchived?: boolean;
  /**
   * The chat's methodology role state (PRD 49 §1.8). Opaque here like
   * {@link BrainChat.capability}: the editor's `persona/chatPersona.ts` is its only
   * reader and writer. Absent ⇒ role off.
   */
  persona?: BrainChatPersona;
  /**
   * What this conversation cost and what memory saved it — attached by the api to
   * every chat payload beside the ticket rollup. Null/absent until it has usage.
   * A LOCAL chat (PRD 36) carries its own, folded on the device from its run usage
   * ledger, merged with the server's figure once the chat is bound.
   */
  spend?: SpendSavingsSummary | null;
  /**
   * The SERVER chat a local chat is bound to (PRD 36) — a projection of the local
   * store's mapping, never stored on the chat row. `id` on a local chat is a view key
   * that never leaves the machine; every server-addressed call (the ticket rail, the
   * gateway's chat attribution, run context, the model's chatId) uses this, or is not
   * made. Absent on a server chat (its `id` IS the server id) and on an unbound one.
   */
  serverId?: number;
  /**
   * The chat's LOCAL client id (its local-first record id) — a projection, like `serverId`, set
   * on a chat this device holds. What a device-addressed call names a chat by when the platform
   * does not know it (the editor's ticket rail on a chat only on this machine). Absent on a chat
   * read from the server alone.
   */
  clientId?: string;
}

/**
 * The id a server-addressed call names for `chat`: its bound server id on a local
 * chat, its own id on a server chat, null on a local chat that is not bound — in which
 * case the call is not made.
 */
export function serverChatIdOf(chat: Pick<BrainChat, 'id' | 'origin' | 'serverId'> | null | undefined): number | null {
  if (!chat) return null;
  const bound = parseSyncId(chat.serverId);
  if (bound != null) return bound;
  return chat.origin === 'local' ? null : chat.id;
}

/**
 * Truthful, server-reported outcome of the project-Evermind LEARN gate for a
 * just-persisted assistant turn: whether the server WILL contribute this turn to the
 * project's Evermind (the same gate `learnFromBrainTurn` applies — project-scoped +
 * seeded + connected head) and the head version it contributes to. The run loop uses
 * it to render a TRUTHFUL `learn` step, replacing the old client-side heuristic guess
 * (which both false-positived and, for a connected-but-empty Evermind, false-negatived).
 */
/** Per-Evermind learn result — mirrors the api `EvermindTargetOutcome`. A surface's
 *  project can fan out to MANY Everminds (its own head + the IDE builds grouped under
 *  it); each is named BY ID so the operator can triage which one did/didn't learn. */
export interface EvermindLearnTarget {
  /** The Evermind-bearing project id (the build's storage project, or the surface project). */
  projectId: number;
  /** Immutable version ref `evermind/project/<t>/<p>/v<version>`; null when unseeded. */
  ref: string | null;
  version: number;
  name: string;
  learned: boolean;
  reason: 'not-attached' | 'not-seeded' | 'frozen' | 'too-short' | null;
}

export interface EvermindLearnOutcome {
  learned: boolean;
  version: number;
  /**
   * When `learned` is false, WHY the turn wasn't contributed — mirrors the api's
   * `BrainLearnSkipReason` so the run loop can render an EXPLAINED (muted) skip step
   * instead of silently showing nothing. Absent/null when the turn was contributed.
   *   `not-attached` chat isn't bound to a project · `not-seeded` no base model yet ·
   *   `frozen` Evermind is read-only · `too-short` no teachable assistant text ·
   *   `memory-off` the chat's Memory switch is off (silent, like `too-short`).
   */
  reason?: 'not-attached' | 'not-seeded' | 'frozen' | 'too-short' | 'memory-off' | null;
  /**
   * Per-Evermind breakdown WITH IDs — present when the chat is project-attached. A
   * project can target 0, 1, or many Everminds; this names each so "which Evermind
   * (didn't) learn" is triageable instead of a single ambiguous "this project".
   */
  targets?: EvermindLearnTarget[];
}

/** A single message within a chat. */
export interface BrainMessage {
  id: number;
  role: string;
  content: string;
  metadata: string | null;
  /**
   * Who sent a human (role 'user') message - a fact of the message, stamped server-side from the
   * authenticated caller. The server answers the chat owner for a legacy row; null for assistant /
   * agent / system rows and for a message written on this device alone (the reader's own).
   */
  authorUserId?: string | null;
  seq: number;
  createdAt: string;
  /**
   * Transient (NOT persisted, NOT returned by getMessages): the learn-gate outcome
   * the send-messages response computed for THIS turn, attached to the returned
   * assistant message so the run loop can render a truthful learn step. Absent on
   * loaded/historical messages and on non-assistant turns.
   */
  evermindLearn?: EvermindLearnOutcome;
  /** AI credits this turn cost (the API's figure, read back from its settled usage rows); absent or 0 for a free turn. */
  creditsCharged?: number;
  /** The turn was served by Auto, which is included and spends no credits. */
  auto?: boolean;
}

/**
 * The message role used for durable tool/memory STEP rows the agent loop persists
 * (so a reload can reconstruct the timeline steps — the live trace is in-memory only).
 * These rows are NOT conversation turns: their `content` is empty and the payload
 * lives in `metadata` (`{ kind:'step', … }`). The timeline reconstructs them into
 * tool/recall/learn/reconcile nodes; every OTHER consumer that treats the message
 * list as a dialogue (the model seed, a summary/PRD transcript, a plain bubble list)
 * must exclude them via {@link isStepMessage}.
 */
export const STEP_MESSAGE_ROLE = 'tool';

/** True when a persisted message is a durable tool/memory STEP row (role ===
 *  {@link STEP_MESSAGE_ROLE}) rather than a user/assistant conversation turn. */
export function isStepMessage(m: { role: string }): boolean {
  return m.role === STEP_MESSAGE_ROLE;
}

/**
 * Attach the send-messages response's TRUTHFUL learn-gate {@link EvermindLearnOutcome}
 * (transient — never persisted, never returned by getMessages) onto the assistant
 * turn(s) a `POST /chats/:id/messages` just persisted, so the Brain run loop renders a
 * `learn` step (or an EXPLAINED muted skip step, via {@link EvermindLearnOutcome.reason})
 * exactly when the server contributed — instead of a client-side guess.
 *
 * The ONE shared implementation every persistence adapter (web app + VS Code webview)
 * calls, so the two can't drift: a divergence here silently disables the learn/skip step
 * on one surface — the VSIX regression that made "Connected, yet nothing learned" an
 * unexplained mystery again while the web app showed it correctly. Generic over the
 * message shape so each surface's own `BrainMessage` type flows through unchanged.
 */
export function attachEvermindLearn<M extends { role: string }>(
  messages: M[],
  outcome: EvermindLearnOutcome | null | undefined,
): M[] {
  if (!outcome) return messages;
  return messages.map((m) => (m.role === 'assistant' ? { ...m, evermindLearn: outcome } : m));
}

/**
 * Render a one-line, plain-text status for a learn-gate {@link EvermindLearnOutcome} —
 * the non-React equivalent of the timeline's learn/skip step, for a host that streams
 * Markdown (the native VS Code `@builderforce` chat participant) rather than mounting
 * the `<BrainTimeline>`. Returns null when there's nothing worth surfacing (no outcome,
 * or a mundane `too-short` turn), so learning is VISIBLE on every surface, not just the
 * ones that render the timeline. Keep the skip phrasing in sync with brain-ui's
 * `learnSkipReason` labels.
 */
export function formatEvermindLearnStep(outcome: EvermindLearnOutcome | null | undefined): string | null {
  if (!outcome) return null;

  // Multi-target: name EACH Evermind by id + version so a fan-out is triageable — the
  // operator can't act on a bare "this project has no Evermind" when a project targets
  // many builds' Everminds. Falls through to the single-line legacy phrasing below when
  // the server didn't send a per-target breakdown.
  const targets = outcome.targets;
  if (targets && targets.length > 0) {
    const label = (t: EvermindLearnTarget): string => `${t.name} (proj #${t.projectId}${t.version ? ` v${t.version}` : ''})`;
    const learned = targets.filter((t) => t.learned);
    const skipped = targets.filter((t) => !t.learned && t.reason && t.reason !== 'too-short');
    const parts: string[] = [];
    if (learned.length > 0) parts.push(`Contributed this turn to ${learned.map(label).join(', ')}`);
    for (const t of skipped) {
      const why = t.reason === 'not-seeded' ? 'not set up yet' : t.reason === 'frozen' ? 'frozen (read-only)' : String(t.reason);
      parts.push(`skipped ${label(t)} — ${why}`);
    }
    return parts.length > 0 ? `🧠 ${parts.join('; ')}.` : null;
  }

  if (outcome.learned) return `🧠 Contributed this turn to the project Evermind (v${outcome.version}).`;
  switch (outcome.reason) {
    case 'not-attached':
      return "🧠 Not learned this turn — this chat isn't attached to a project, so it can't train a project Evermind.";
    case 'not-seeded':
      return "🧠 Not learned this turn — this project's Evermind isn't set up yet.";
    case 'frozen':
      return "🧠 Not learned this turn — this project's Evermind is frozen (read-only).";
    default:
      return null; // `too-short` (or unknown): a one-line turn isn't a teaching signal.
  }
}

/** An uploaded attachment reference attached to an outgoing message. */
export interface ChatInputAttachment {
  key: string;
  name: string;
  type: string;
  /**
   * Model-visible image source for vision turns — a `data:` URL (inlined small
   * images) or a short-lived signed public URL (large images). Present only for
   * raster images; when set, the attachment becomes an `image_url` content part
   * the vision model can actually see, instead of a plain text link.
   */
  imageUrl?: string;
}

/**
 * Modality is a free-form string in the core (e.g. 'designer' | 'video' | 'llm').
 * The host maps it to a system prompt via `BrainConfig.resolveSystemPrompt`.
 */
export type BrainModality = string;
