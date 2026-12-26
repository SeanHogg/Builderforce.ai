import { logVerbose } from "../../globals.js";
import type { ReplyPayload } from "../types.js";
import type { CommandHandler, HandleCommandsParams } from "./commands-types.js";

type TextCommandDefinition = {
  /** The command including its slash; also the name used in the unauthorized-sender log line. */
  name: string;
  /** Other spellings of the command. */
  aliases?: string[];
  /** Also match when text follows the command. Default: the whole message must be the command. */
  acceptsArgs?: boolean;
  /** Extra trigger, for a command that can also arrive as an inline directive. */
  requested?: (params: HandleCommandsParams) => boolean;
  reply: (params: HandleCommandsParams) => Promise<ReplyPayload | undefined>;
};

/** Handler for a command that only replies: it ignores other messages and answers authorized senders only. */
export function defineTextCommand(definition: TextCommandDefinition): CommandHandler {
  const names = [definition.name, ...(definition.aliases ?? [])];
  return async (params, allowTextCommands) => {
    if (!allowTextCommands) {
      return null;
    }
    const body = params.command.commandBodyNormalized;
    const matched =
      definition.requested?.(params) ||
      names.some((name) => body === name || (definition.acceptsArgs && body.startsWith(`${name} `)));
    if (!matched) {
      return null;
    }
    if (!params.command.isAuthorizedSender) {
      logVerbose(
        `Ignoring ${definition.name} from unauthorized sender: ${params.command.senderId || "<unknown>"}`,
      );
      return { shouldContinue: false };
    }
    return { shouldContinue: false, reply: await definition.reply(params) };
  };
}
