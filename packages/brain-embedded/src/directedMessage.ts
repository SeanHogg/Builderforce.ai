/**
 * Directed messages — addressing a chat turn to a participant, not the BRAIN.
 *
 * A BuilderForce chat is multi-party: alongside the BRAIN (the agent that
 * executes build/change requests) a chat can have other participants — invited
 * teammate agents and humans. Not every message is a directive for the BRAIN to
 * run: a user can @-tag a participant and simply talk to them. Such a turn is a
 * normal `user` message tagged with `{ addressedTo: {...} }` in its metadata; the
 * conversation loop reads that flag and does NOT start a BRAIN run for it, while
 * the transcript still shows who it was addressed to. An untagged message (or one
 * addressed to the BRAIN) runs the agent loop as before.
 *
 * `addressedTo` has two shapes. ONE participant is stored as the participant
 * itself (`{kind:'agent'|'human', ref, name}`). SEVERAL — a canvas group turn that
 * asks every agent on the board at once — are stored as
 * `{kind:'group', members:[…participants]}`. Readers go through
 * {@link parseDirectedRecipients}, which answers a list for both, so no surface
 * has to know which shape a row carries.
 *
 * This is the single source of truth for the convention, shared by the send path
 * (which skips the run), the auto-reply guard, and any surface that renders the
 * "→ recipients" badge.
 */

/** A non-BRAIN participant a message can be addressed to. */
export interface DirectedRecipient {
  /** 'agent' = an invited teammate agent; 'human' = an invited person. */
  kind: 'agent' | 'human';
  /** Stable id/ref of the participant (an agentRef, or a user id/handle). */
  ref: string;
  /** Display name shown in the composer chip + the transcript badge. */
  name: string;
}

/** A turn addressed to several participants at once (a canvas group turn). */
export interface DirectedGroup {
  kind: 'group';
  members: DirectedRecipient[];
}

/** The metadata key that flags a user message as addressed to a participant. */
export const ADDRESSED_TO_META_KEY = 'addressedTo';

/** The metadata key that attributes an assistant turn to a specific participant
 *  (an invited agent that replied), rather than the default BRAIN. Mirrors
 *  {@link ADDRESSED_TO_META_KEY} on the answering side. */
export const AUTHORED_BY_META_KEY = 'authoredBy';

/** A well-formed participant, or null — the one validation both keys share. */
function asRecipient(value: unknown): DirectedRecipient | null {
  const a = value as Partial<DirectedRecipient> | null | undefined;
  if (a && typeof a.ref === 'string' && typeof a.name === 'string' && (a.kind === 'agent' || a.kind === 'human')) {
    return { kind: a.kind, ref: a.ref, name: a.name };
  }
  return null;
}

/** The participant that authored an assistant turn, or `null` for the BRAIN. */
export function parseMessageAuthor(msg: { metadata?: string | null }): DirectedRecipient | null {
  if (!msg.metadata) return null;
  try {
    return asRecipient((JSON.parse(msg.metadata) as { authoredBy?: unknown }).authoredBy);
  } catch {
    /* not an attributed message */
  }
  return null;
}

/**
 * Merge an `addressedTo` flag into a message's metadata object (preserving any
 * other keys, e.g. `attachments`). One recipient is stored as itself; two or more
 * as a {@link DirectedGroup}. Returns a serialized string, or `undefined` when
 * there is nothing to store — ready to hand to `persistence.sendMessages`.
 */
export function withDirectedMetadata(
  recipient: DirectedRecipient | readonly DirectedRecipient[] | null | undefined,
  base?: Record<string, unknown>,
): string | undefined {
  const meta: Record<string, unknown> = { ...(base ?? {}) };
  const given: readonly DirectedRecipient[] = recipient == null ? [] : 'kind' in recipient ? [recipient] : recipient;
  // Only WHO is stored: what a surface also knows about them (an area) is read live.
  const list = given.map(({ kind, ref, name }): DirectedRecipient => ({ kind, ref, name }));
  if (list.length === 1) meta[ADDRESSED_TO_META_KEY] = list[0];
  else if (list.length > 1) meta[ADDRESSED_TO_META_KEY] = { kind: 'group', members: list } satisfies DirectedGroup;
  return Object.keys(meta).length > 0 ? JSON.stringify(meta) : undefined;
}

/**
 * Everyone a persisted message was addressed to — empty for a BRAIN turn, one
 * entry for a directed turn, several for a group turn.
 *
 * Group rows written before members carried names stored bare agent refs
 * (`{kind:'group', refs}`); those still read as addressed, named by their ref, so
 * the transcript says SOMETHING true about them and the BRAIN still stays idle.
 */
export function parseDirectedRecipients(msg: { metadata?: string | null }): DirectedRecipient[] {
  if (!msg.metadata) return [];
  try {
    const a = (JSON.parse(msg.metadata) as { addressedTo?: unknown }).addressedTo as
      | { kind?: unknown; members?: unknown; refs?: unknown }
      | null
      | undefined;
    if (!a || typeof a !== 'object') return [];
    if (a.kind !== 'group') {
      const one = asRecipient(a);
      return one ? [one] : [];
    }
    if (Array.isArray(a.members)) {
      return a.members.map(asRecipient).filter((r): r is DirectedRecipient => r !== null);
    }
    if (Array.isArray(a.refs)) {
      return a.refs
        .filter((ref): ref is string => typeof ref === 'string' && ref.length > 0)
        .map((ref) => ({ kind: 'agent' as const, ref, name: ref }));
    }
  } catch {
    /* not a directed message */
  }
  return [];
}

/**
 * True when a message is addressed to one or more participants — a directed OR a
 * group turn — so the BRAIN must NOT run for it: whoever it was put to owns the
 * reply.
 */
export function isDirectedToParticipant(msg: { metadata?: string | null }): boolean {
  return parseDirectedRecipients(msg).length > 0;
}

/**
 * The participants a turn is addressed to, as a list: a group's members, an array itself, one recipient as `[itself]`; empty
 * for none. A single object with a dropped `kind` is still one recipient (composer/roster bugs used to drop it).
 */
export function directedRecipientList(
  recipient: DirectedRecipient | DirectedGroup | readonly DirectedRecipient[] | null | undefined,
): readonly DirectedRecipient[] {
  if (recipient == null) return [];
  // Array.isArray is the runtime check; `readonly T[]` does not narrow, so we cast.
  const one = recipient as DirectedRecipient | DirectedGroup;
  return Array.isArray(recipient) ? recipient : one.kind === 'group' ? ((one as DirectedGroup).members ?? []) : [one as DirectedRecipient];
}

/**
 * The invited agents a directed turn should dispatch to. Humans are omitted —
 * they are notified out-of-band, not run. A missing `kind` still dispatches
 * (composer/roster bugs used to drop `kind` and then silently skip the reply).
 */
export function directedAgentRecipients(
  recipient: DirectedRecipient | DirectedGroup | readonly DirectedRecipient[] | null | undefined,
): DirectedRecipient[] {
  // A single object with a dropped `kind` must still dispatch as an agent (`directedRecipientList`).
  const list: readonly { kind?: string; ref?: string; name?: string }[] = directedRecipientList(recipient);
  const seen = new Set<string>();
  const out: DirectedRecipient[] = [];
  for (const r of list) {
    if (!r || typeof r.ref !== 'string' || !r.ref || r.kind === 'human') continue;
    if (seen.has(r.ref)) continue;
    seen.add(r.ref);
    out.push({ kind: 'agent', ref: r.ref, name: typeof r.name === 'string' && r.name ? r.name : r.ref });
  }
  return out;
}

/**
 * A composer's recipient choice: `null` = auto (follow any leading @mention),
 * `'brain'` = explicitly the BRAIN, or an explicit participant. An explicit
 * choice always wins over a typed @mention.
 */
export type RecipientChoice = DirectedRecipient | 'brain' | null;

/** An in-progress "@mention" being typed at the caret — what a composer typeahead
 *  offers a picker for. */
export interface MentionToken {
  /** The text typed after '@' (before the caret); '' right after typing '@'. */
  query: string;
  /** Index of the '@' character in the text. */
  start: number;
  /** Index just past the query (the caret position). */
  end: number;
}

/**
 * Detect an in-progress "@mention" at the caret, for a composer typeahead. The
 * token is an '@' at the start of the text or right after whitespace, followed by
 * a run of non-whitespace, non-'@' characters, with the caret inside that run.
 * Returns null when the caret is not in such a token (so no picker should show).
 * Deliberately mirrors {@link mentionRecipient}'s `@([^\s@]+)` grammar so what the
 * typeahead offers and what a leading mention resolves to stay consistent.
 */
export function activeMentionToken(text: string, caret: number): MentionToken | null {
  return activeSigilToken(text, caret, '@');
}

/**
 * The in-progress token a composer typeahead is typing at the caret: `sigil` at the start of the
 * text or right after whitespace, then one unbroken run (no whitespace, no further `sigil`) that
 * contains the caret. The ONE reader for `@mention` and `#ticket` tokens. Null when the caret is
 * not in such a token (an email address's '@' never triggers).
 */
export function activeSigilToken(text: string, caret: number, sigil: string): MentionToken | null {
  const at = text.lastIndexOf(sigil, Math.max(0, caret - 1));
  // No sigil, or the caret sits at/before it (nothing is being typed into a token).
  if (at < 0 || at >= caret) return null;
  // Must start the text or follow whitespace.
  if (at > 0 && !/\s/.test(text[at - 1])) return null;
  const query = text.slice(at + 1, caret);
  // The run from the sigil to the caret must be one unbroken token.
  if (/\s/.test(query) || query.includes(sigil)) return null;
  return { query, start: at, end: caret };
}

/**
 * Filter + rank participants for a mention query — case-insensitive substring
 * match, name-start matches first. An empty query returns every participant (so
 * typing a bare '@' opens the full roster). Shared by every composer's typeahead.
 */
export function filterMentionCandidates(participants: DirectedRecipient[], query: string): DirectedRecipient[] {
  const q = query.trim().toLowerCase();
  if (!q) return participants;
  return participants
    .map((p) => ({ p, idx: p.name.toLowerCase().indexOf(q) }))
    .filter((s) => s.idx >= 0)
    .sort((a, b) => a.idx - b.idx || a.p.name.localeCompare(b.p.name))
    .map((s) => s.p);
}

/** A name in the letters and digits a mention is written in: "Chief Counsel" is "@ChiefCounsel". */
const runTogether = (name: string): string => name.replace(/[^\p{L}\p{N}]+/gu, '');

/** Resolve a leading "@name" in composer text to one of `participants`, if any; a name written in full and run together comes first. */
export function mentionRecipient(text: string, participants: DirectedRecipient[]): DirectedRecipient | null {
  const m = /^\s*@([^\s@]+)/.exec(text);
  if (!m) return null;
  const tag = m[1].toLowerCase();
  return (
    participants.find((p) => runTogether(p.name.toLowerCase()) === tag) ??
    participants.find((p) => {
      const name = p.name.toLowerCase();
      return name === tag || name.split(/\s+/)[0] === tag || name.startsWith(tag);
    }) ?? null
  );
}

/**
 * The effective target of the next message: an explicit BRAIN pick wins (→ null,
 * runs the BRAIN); else an explicit participant; else a leading @mention; else the
 * BRAIN. Shared by every composer so routing is identical across surfaces.
 */
export function resolveRecipient(choice: RecipientChoice, mention: DirectedRecipient | null): DirectedRecipient | null {
  if (choice === 'brain') return null;
  return choice ?? mention;
}

// ── Ticket tagging (#123) ───────────────────────────────────────────────────────

/** A ticket that can be #tagged in chat. */
export interface ChatTicket {
  /** Unique ticket id (numeric). */
  id: number;
  /** Display title/subject. */
  title: string;
  /** Optional status for display (e.g. "in_progress"). */
  status?: string;
  /** Optional key (e.g. "1-ABC-123"). */
  key?: string;
  /** Reference string (e.g. "#123" or the key). */
  ref?: string;
}

/** Token returned when the caret is inside a #ticket query. */
export interface TicketToken {
  /** The text after '#' that the user is typing. */
  query: string;
  /** Start position of '#' in the text. */
  start: number;
  /** End position (caret) in the text. */
  end: number;
}

/** Alias for ChatTicket, used in ticket autocomplete. */
export type TicketTag = ChatTicket;

/** Alias for activeTicketToken, used in ticket autocomplete. */
export const activeHashtagToken = activeTicketToken;

/**
 * Detect an in-progress "#ticket" tag at the caret, for a composer typeahead.
 * The token is a '#' at the start of the text or right after whitespace, followed
 * by a run of non-whitespace, non-'#' characters, with the caret inside that run.
 * Returns null when the caret is not in such a token.
 */
export function activeTicketToken(text: string, caret: number): TicketToken | null {
  return activeSigilToken(text, caret, '#');
}

/**
 * Filter + rank tickets for a tag query — case-insensitive substring match on
 * title or key. An empty query returns every ticket (so typing a bare '#'
 * opens the full list).
 */
export function filterTicketCandidates(tickets: ChatTicket[], query: string): ChatTicket[] {
  const q = query.trim().toLowerCase();
  if (!q) return tickets;
  return tickets
    .map((t) => {
      const titleIdx = t.title.toLowerCase().indexOf(q);
      const keyIdx = t.key?.toLowerCase().indexOf(q) ?? -1;
      const idx = titleIdx >= 0 ? titleIdx : keyIdx;
      return { t, idx };
    })
    .filter((s) => s.idx >= 0)
    .sort((a, b) => a.idx - b.idx || a.t.title.localeCompare(b.t.title))
    .map((s) => s.t);
}
