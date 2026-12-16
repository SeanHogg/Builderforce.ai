/**
 * What a composer command answers in the chat (PRD 31 §W11, "Local launch from the VSIX").
 *
 * Pure types, no `vscode`: the host (the extension host, or the web page) builds a reply and the surface renders it
 * as a HOST message beside the transcript — never a model turn. Shared by every host and surface
 * (VS Code's `bridgeProtocol.ts` carries these shapes across its bridge).
 */
import type { ComposerHelpModel } from "./types";

/** A follow-up the reply offers: running another composer command (e.g. `/launch external` to open the system browser). */
export interface ComposerReplyAction {
  label: string;
  /** The command line to run, exactly as if typed (`/launch`). */
  command: string;
}

export type ComposerReply =
  /** `/help`, an unknown command, or a typo's syntax: the registry's help model, rendered as a list. */
  | { kind: "help"; help: ComposerHelpModel; lines?: string[] }
  /**
   * A command's outcome or refusal, already worded in the person's language. `refusal: "unavailable"` marks the
   * registry's "cannot run here" answer (the command never ran), so a diagnostics report can tell it from a failure.
   */
  | { kind: "text"; tone: "info" | "error"; lines: string[]; link?: string; actions?: ComposerReplyAction[]; refusal?: "unavailable" };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/** A choice `CommandChoices` draws: a string `value`, an optional string `label`. */
function isHelpChoice(value: unknown): boolean {
  return isRecord(value) && typeof value.value === "string" && (value.label === undefined || typeof value.label === "string");
}

/** An arg or flag `ActionsPane` / `CommandChoices` read: a string `name`, optional `open` / `openHint`, optional well formed `choices`. */
function isHelpParam(value: unknown): boolean {
  return isRecord(value) && typeof value.name === "string"
    && (value.openHint === undefined || typeof value.openHint === "string")
    && (value.open === undefined || typeof value.open === "boolean")
    && (value.choices === undefined || (Array.isArray(value.choices) && value.choices.every(isHelpChoice)));
}

/** A help entry a surface can draw: the strings and flags the Actions list reads (`ActionsPane`), each validated. */
function isHelpEntry(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const availability = value.availability;
  const availabilityOk = isRecord(availability)
    && ((availability.ok === true) || (availability.ok === false && typeof availability.reason === "string"));
  return typeof value.id === "string" && typeof value.syntax === "string" && typeof value.description === "string"
    && typeof value.example === "string"
    && typeof value.insertText === "string" && typeof value.runnable === "boolean"
    && Array.isArray(value.args) && value.args.every(isHelpParam)
    && Array.isArray(value.flags) && value.flags.every(isHelpParam)
    && availabilityOk;
}

/**
 * True when `value` has the shape of a {@link ComposerReply} a surface can draw without throwing. A stored reply crosses a
 * trust boundary (a board's timeline is shared and the server only keeps a reply's allow-listed shape), so every surface that
 * renders one from storage checks it here — ONE owner of the shape, beside the type.
 */
export function isComposerReply(value: unknown): value is ComposerReply {
  if (!isRecord(value)) return false;
  if (value.kind === "help") {
    const help = value.help;
    return isRecord(help) && Array.isArray(help.entries) && help.entries.every(isHelpEntry)
      && (help.unknown === undefined || typeof help.unknown === "string")
      && (value.lines === undefined || isStringArray(value.lines));
  }
  if (value.kind !== "text") return false;
  if ((value.tone !== "info" && value.tone !== "error") || !isStringArray(value.lines)) return false;
  if (value.link !== undefined && typeof value.link !== "string") return false;
  if (value.refusal !== undefined && value.refusal !== "unavailable") return false;
  if (value.actions === undefined) return true;
  return Array.isArray(value.actions)
    && value.actions.every((action) => isRecord(action) && typeof action.label === "string" && typeof action.command === "string");
}

/**
 * The reply a surface draws for a stored row: the stored reply when it is well formed (a `help` reply that was stored without
 * its model — the server drops it — is completed from the live registry's `help`), else null so the caller falls back to the
 * row's `content` ({@link replyFromContent}).
 */
export function storedComposerReply(stored: unknown, liveHelp?: ComposerHelpModel): ComposerReply | null {
  if (isRecord(stored) && stored.kind === "help" && stored.help === undefined && liveHelp) {
    const lines = isStringArray(stored.lines) ? stored.lines : undefined;
    return { kind: "help", help: liveHelp, ...(lines ? { lines } : {}) };
  }
  return isComposerReply(stored) ? stored : null;
}

/** A plain-text reply from a row's `content` (its lines): what a malformed or absent stored reply falls back to. */
export function replyFromContent(content: string): ComposerReply {
  return { kind: "text", tone: "info", lines: content.split("\n").filter((line) => line.trim().length > 0) };
}

/** What a composer line comes to once the host has answered it (in the host; never on the wire). */
export type ComposerOutcome =
  | { handled: false; text?: string }
  | { handled: true; reply: ComposerReply };

/**
 * The host's IMMEDIATE answer to `composer.input`: not a command (send it to the chat as usual), or
 * an acknowledged job whose reply follows as a `ComposerReplyFrame` carrying the same `jobId` — a
 * command may wait on the person (a trust question, a folder pick), so no request is held open for it.
 */
export type ComposerInputResult =
  | { handled: false; text?: string }
  | { handled: true; jobId: string };

/** The body of the pushed reply for a job (`COMPOSER_REPLY_FRAME`). */
export interface ComposerJobReply {
  jobId: string;
  /** The live reply (a launch's link keeps its token here; the stored row never has it). */
  reply: ComposerReply;
  /** The host wrote the reply as a row of the chat. False ⇒ the surface must show `reply` itself. */
  recorded: boolean;
}

/** What the webview receives with `init` to draw the `/` menu's Actions tab. */
export interface ComposerCommandsInit {
  help: ComposerHelpModel;
}
