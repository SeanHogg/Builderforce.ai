/**
 * The structured reply a `/` composer command's reply row carries (`ComposerReply` in brain-embedded), as a SHARED transcript
 * (a board's timeline, a Brain chat) may KEEP it. The transcript is read by everyone on the chat, so a reply is allow-listed
 * by SHAPE, not just by size: anything outside the shape below is dropped, and the client falls back to the row's readable `content`.
 *
 * - `text`: `tone` ∈ info|error, `lines` (string[]), an optional `refusal: 'unavailable'`, an optional http(s) `link`, optional follow-up `actions`, each a
 *   `{ label, command }` whose command is a `/command` line (the same grammar the composer parses). A label is a short
 *   one-line string: control characters are stripped and it is capped (the client also shows the command beside it).
 * - `help`: only its optional `lines`. The help MODEL is not stored: the client re-derives it from its live registry.
 *
 * ONE owner for every transcript that keeps a reply (creation timeline, Brain chat messages).
 */

const MAX_LINES = 50;
const MAX_LINE_CHARS = 2000;
const MAX_LINK_CHARS = 2048;
const MAX_ACTIONS = 8;
export const MAX_ACTION_LABEL_CHARS = 80;
const MAX_COMMAND_CHARS = 500;
/** The serialised reply's ceiling: past it the reply is dropped (never truncated into a string). */
export const COMMAND_REPLY_JSON_CAP = 8192;

/** A follow-up command line: `/` + a lowercase command id, then optional arguments. */
const COMMAND_LINE_RE = /^\/[a-z][a-z-]*( .*)?$/;
const HTTP_URL_RE = /^https?:\/\//i;
// Built from an escaped string so the source holds no raw U+2028/U+2029 (they terminate a regex literal).
const CONTROL_CHARS_RE = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]', 'g');

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A label as the button shows it: control characters (newlines, bidi/format controls aside) removed, trimmed, capped. */
export function cleanActionLabel(label: string): string {
  return label.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_ACTION_LABEL_CHARS);
}

function sanitizeLines(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_LINES) return null;
  const lines: string[] = [];
  for (const line of raw) {
    if (typeof line !== 'string' || line.length > MAX_LINE_CHARS) return null;
    lines.push(line);
  }
  return lines;
}

function sanitizeActions(raw: unknown): Array<{ label: string; command: string }> | null {
  if (!Array.isArray(raw) || raw.length > MAX_ACTIONS) return null;
  const actions: Array<{ label: string; command: string }> = [];
  for (const action of raw) {
    if (!isRecord(action) || typeof action.label !== 'string' || typeof action.command !== 'string') return null;
    if (action.command.length > MAX_COMMAND_CHARS || !COMMAND_LINE_RE.test(action.command)) return null;
    actions.push({ label: cleanActionLabel(action.label), command: action.command });
  }
  return actions;
}

/** The reply's allow-listed form, or undefined when it is not the shape (or is too large): the caller keeps no reply then. */
export function sanitizeComposerReply(raw: unknown): Record<string, unknown> | undefined {
  if (!isRecord(raw)) return undefined;
  let reply: Record<string, unknown>;
  if (raw.kind === 'help') {
    const lines = raw.lines === undefined ? undefined : sanitizeLines(raw.lines);
    if (lines === null) return undefined;
    reply = { kind: 'help', ...(lines ? { lines } : {}) };
  } else if (raw.kind === 'text') {
    if (raw.tone !== 'info' && raw.tone !== 'error') return undefined;
    const lines = sanitizeLines(raw.lines);
    if (!lines) return undefined;
    if (raw.link !== undefined && (typeof raw.link !== 'string' || raw.link.length > MAX_LINK_CHARS || !HTTP_URL_RE.test(raw.link))) return undefined;
    const actions = raw.actions === undefined ? undefined : sanitizeActions(raw.actions);
    if (actions === null) return undefined;
    reply = {
      kind: 'text', tone: raw.tone, lines,
      ...(typeof raw.link === 'string' ? { link: raw.link } : {}),
      ...(actions && actions.length > 0 ? { actions } : {}),
      // The "cannot run here" mark (the command never ran): read by the copied diagnostics report. Any other value is dropped.
      ...(raw.refusal === 'unavailable' ? { refusal: 'unavailable' } : {}),
    };
  } else {
    return undefined;
  }
  return JSON.stringify(reply).length <= COMMAND_REPLY_JSON_CAP ? reply : undefined;
}
