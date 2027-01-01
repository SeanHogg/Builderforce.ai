/**
 * What the composer does with a line and with a menu choice (PRD 31 §W11), as plain functions over
 * ports so every path is testable: ONE place decides that a line is a `/` command and ONE function
 * (`deps.runCommand`) runs it — the typed line, an Actions-menu entry and a reply's follow-up button
 * all take it, so none of them runs a command without the chat history showing it.
 */
import { composerCommandName } from './parse';
import type { ComposerHelpModel } from './types';
import type { ComposerInputResult, ComposerReply } from './reply';
import type { CommandRunResult } from './runLine';

/** The `//` escape: a literal `/…` message. The host unescapes it, so the one rule stays in the parser. */
const ESCAPED_LINE = /^\s*\/\//;

/**
 * A line the registry will answer (a command, a typo of one, or `/help`): it is recorded and run, never sent to a
 * model. Decided by brain-embedded's OWN grammar (`composerCommandName`, the first step of `parseComposerInput` that
 * the host's `classifyComposerLine` runs), so the panel and the host cannot disagree and no line is recorded as a
 * command that the host then calls a message.
 */
export function isCommandLine(text: string): boolean {
  return composerCommandName(text) !== undefined;
}

/** Only these lines can be commands; anything else goes straight through the turn door. */
export function mayBeComposerCommand(text: string): boolean {
  return isCommandLine(text) || ESCAPED_LINE.test(text);
}

export interface CommandActionDeps {
  draft: { get(): string; set(text: string): void };
  /** The turn door's submit: sends what the box holds. */
  submit: () => void;
  /** Put text in the box and focus it (an Actions entry that needs arguments). */
  seed: (text: string) => void;
  /** Record and run a command line (`runCommandLine`, wired to the chat). */
  runCommand: (line: string) => Promise<CommandRunResult>;
  /** Ask the host about a `//` line (not recorded: it is a message). Rejects when the host refused. */
  ask: (line: string) => Promise<ComposerInputResult>;
  /** Show a reply or failure that has no transcript row to live in (the chat could not record it, or no host answered). */
  showFailure: (reply: ComposerReply) => void;
  /** The command line a sentence stands for (`spokenCommandLine`), or undefined when it is a message. Absent ⇒ none is. */
  spoken?: (line: string) => string | undefined;
  /**
   * Keeps a line whose meaning is not known yet (`heldCommand`) in the box and answers true: nothing is run or sent now. The
   * surface submits it again, or queues it with `queueAfter`, once it is known. Called on every submit. Absent ⇒ none is kept.
   */
  hold?: (line: string, queueAfter?: () => void) => boolean;
}

const errorReply = (message: string): ComposerReply => ({ kind: 'text', tone: 'error', lines: [message] });
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function composerCommandActions(deps: CommandActionDeps) {
  const { draft, submit, seed, runCommand, ask, showFailure } = deps;

  /** What a finished run needs from the caller; `typed` is the box's line to give back or send (absent for a menu run). */
  const settle = (result: CommandRunResult, typed?: string): void => {
    switch (result.kind) {
      case 'started':
        return; // the host owns it from here: its reply row and frame follow
      case 'unrecorded':
      case 'refused':
        // Nothing will answer the line: it goes back to the box to try again, and the error is shown.
        if (typed !== undefined) draft.set(typed);
        showFailure(errorReply(result.error));
        return;
      case 'notCommand':
        // Unreachable with the shared grammar; if a host ever disagrees the line goes back to the box. It is NEVER also
        // sent as a turn (its row is already in the chat), so there is one message, not two.
        if (typed !== undefined) draft.set(result.text ?? typed);
        return;
    }
  };

  /** Run a command line the person did not type in the box (an Actions entry, a reply's follow-up). */
  const run = (line: string): void => {
    void runCommand(line).then((result) => settle(result));
  };

  /** The line in the box; a sentence that stands for a command reads as that command, and takes its one path from here on. */
  const line = (): string => {
    const text = draft.get().trim();
    return deps.spoken?.(text) ?? text;
  };

  const submitLine = (): void => {
    if (deps.hold?.(draft.get().trim())) return;
    const text = line();
    if (!mayBeComposerCommand(text)) {
      submit();
      return;
    }
    draft.set('');
    if (isCommandLine(text)) {
      void runCommand(text).then((result) => settle(result, text));
      return;
    }
    // An escaped `//…`: the host unescapes it; the turn door sends it (with its one slash removed).
    void ask(text).then(
      (result) => {
        draft.set(result.handled ? text : (result.text ?? text));
        if (!result.handled) submit();
      },
      (error: unknown) => {
        draft.set(text); // the line goes back to the box; it is never sent as a message unanswered
        showFailure(errorReply(messageOf(error)));
      },
    );
  };

  /** An Actions-menu choice: an entry with no required argument runs at once, any other is put in the box. */
  const choose = (help: ComposerHelpModel, id: string): void => {
    const entry = help.entries.find((candidate) => candidate.id === id);
    if (!entry) return;
    if (entry.runnable) run(`/${entry.id}`);
    else seed(entry.insertText);
  };

  /** Alt+Enter's "queue for after the run": a command is answered now (it starts no run), anything else is queued. */
  const queueOr = (queueAfter: () => void) => (): void => {
    if (deps.hold?.(draft.get().trim(), queueAfter)) return;
    if (mayBeComposerCommand(line())) submitLine();
    else queueAfter();
  };

  return { submitLine, run, choose, queueOr };
}
