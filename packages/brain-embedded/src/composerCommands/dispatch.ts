/**
 * The ONE answer to a composer line (PRD 31 §W11, Rev 2 item 10), for every host (the VS Code extension host, the web
 * page's in-page host): brain-embedded's deterministic parser decides whether the line is a command, and a
 * command is answered HERE — run, refused or explained — and never forwarded to the model.
 *
 * - `message` → not handled: the chat sends it as usual (`/api/users returns 500` is one).
 * - `escaped` (`//…`) → not handled, with the one-slash text to send.
 * - `/help [command]` → the registry's help model.
 * - unknown → "no such command" + every command.
 * - invalid → its problems, worded, + that command's help.
 * - unavailable → the reason.
 * - a command → its executor (a throw is reported in the reply, never swallowed).
 */
import { parseComposerInput } from "./parse";
import { HELP_COMMAND_ID } from "./registry";
import type { ComposerCommandProblem, ComposerCommandRegistry, ComposerInput } from "./types";
import type { ComposerOutcome, ComposerReply } from "./reply";

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * What the dispatch hands an executor besides the arguments. Optional everywhere: an executor that ignores it (every
 * one the VS Code host registers) compiles and runs unchanged.
 */
export interface ComposerExecutionContext {
  /** Aborted when the surface that ran the command goes away (the web composer unmounts). Absent ⇒ never cancelled. */
  signal?: AbortSignal;
}

/** Runs one parsed command. `args` are the parser's canonical values. */
export type ComposerCommandExecutor = (
  args: Record<string, string | string[]>,
  context?: ComposerExecutionContext,
) => Promise<ComposerReply>;

/**
 * One executor per value of a command's `action` argument (`/manifest init | move`). The parser
 * has already refused any value not in the command's choices, so a missing executor is a host
 * wiring error: it throws, and `handleComposerInput` reports it.
 */
export function actionExecutor(actions: Readonly<Record<string, ComposerCommandExecutor>>): ComposerCommandExecutor {
  return async (args, context) => {
    const action = String(args.action);
    const run = actions[action];
    if (!run) throw new Error(`no executor for the "${action}" action`);
    return context ? run(args, context) : run(args);
  };
}

/**
 * Thrown by an executor whose owner left between the registry being built and the line running (a page that
 * registered a command unmounted). It carries no wording of its own: the dispatch answers it like a command this host
 * does not have, in the host's own language (`helpForUnknown`), so no English literal reaches a person.
 */
export class ComposerCommandGoneError extends Error {
  constructor(readonly id: string) {
    super(`the "${id}" command is no longer available here`);
    this.name = "ComposerCommandGoneError";
  }
}

/** The sentences a dispatch itself words (everything else a command says, it words itself). */
export interface ComposerDispatchText {
  /** `/x` cannot run here, and why. */
  unavailable(id: string, reason: string): string;
  /** Heads the problems of a command that did not parse. */
  invalid(id: string): string;
  problem(problem: ComposerCommandProblem): string;
  /** A command threw. */
  failed(id: string, message: string): string;
}

export interface ComposerDispatchDeps {
  registry: ComposerCommandRegistry;
  text: ComposerDispatchText;
  /** By command id. A registered command with no executor is a host wiring error, answered as a failure. */
  executors: Readonly<Record<string, ComposerCommandExecutor>>;
  /**
   * Words a throw this host knows (VS Code: a write the containment check refused). Undefined ⇒ the generic
   * `text.failed` reply.
   */
  mapError?: (error: unknown, id: string) => ComposerReply | undefined;
  /** Read when a command starts; handed to its executor as `context.signal`. */
  signal?: () => AbortSignal | undefined;
}

const errorReply = (lines: string[]): ComposerReply => ({ kind: "text", tone: "error", lines });

/** A line the registry says is a command (or a typo of one): everything `parseComposerInput` answers except "not a command". */
export type ComposerCommandInput = Exclude<ComposerInput, { kind: "message" | "escaped" }>;

/** What a line is, before anything runs: ordinary text for the chat (an escaped `//…` with its one slash removed), or a command to answer. */
export type ComposerLine = { handled: false; text?: string } | { handled: true; input: ComposerCommandInput };

/** The ONE parse step: registry only, no execution. `handleComposerInput` and the host's acknowledged job both start here. */
export function classifyComposerLine(text: string, registry: Pick<ComposerCommandRegistry, "get">): ComposerLine {
  const input = parseComposerInput(text, registry);
  if (input.kind === "command" && input.id === "improve") return { handled: false };
  switch (input.kind) {
    case "message":
      return { handled: false };
    case "escaped":
      return { handled: false, text: input.text };
    default:
      return { handled: true, input };
  }
}

/** Answer a classified command: run, refuse or explain it. A throw from an executor is reported in the reply, never swallowed. */
export async function replyToComposerLine(input: ComposerCommandInput, deps: ComposerDispatchDeps): Promise<ComposerReply> {
  const { registry, text: copy, executors } = deps;
  switch (input.kind) {
    case "unknown":
      return { kind: "help", help: registry.helpForUnknown(input.name) };
    case "unavailable":
      // Marked as a refusal (the command never ran), so a diagnostics report can tell it from a failure.
      return { kind: "text", tone: "error", refusal: "unavailable", lines: [copy.unavailable(input.id, input.reason)] };
    case "invalid":
      return { kind: "help", help: registry.help(input.id), lines: [copy.invalid(input.id), ...input.problems.map((problem) => copy.problem(problem))] };
    case "command": {
      if (input.id === HELP_COMMAND_ID) {
        const about = input.args.command;
        return { kind: "help", help: registry.help(typeof about === "string" ? about : undefined) };
      }
      const run = executors[input.id];
      // A registered id with no executor is a wiring error; it is answered like a command this host does not have.
      if (!run) return { kind: "help", help: registry.helpForUnknown(input.id) };
      try {
        const signal = deps.signal?.();
        // No signal ⇒ the executor is called with its arguments alone, exactly as before the context existed.
        return await (signal ? run(input.args, { signal }) : run(input.args));
      } catch (error) {
        // The owner of the command left: answered like a command this host does not have (the host's own wording).
        if (error instanceof ComposerCommandGoneError) return { kind: "help", help: registry.helpForUnknown(input.id) };
        const mapped = deps.mapError?.(error, input.id);
        if (mapped) return mapped;
        return errorReply([copy.failed(input.id, messageOf(error))]);
      }
    }
  }
}

export async function handleComposerInput(text: string, deps: ComposerDispatchDeps): Promise<ComposerOutcome> {
  const line = classifyComposerLine(text, deps.registry);
  return line.handled ? { handled: true, reply: await replyToComposerLine(line.input, deps) } : line;
}
