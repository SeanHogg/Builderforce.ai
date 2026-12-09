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
  /** A command's outcome or refusal, already worded in the person's language. */
  | { kind: "text"; tone: "info" | "error"; lines: string[]; link?: string; actions?: ComposerReplyAction[] };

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
