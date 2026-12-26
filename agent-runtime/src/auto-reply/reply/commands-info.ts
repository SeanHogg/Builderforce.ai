import { listSkillCommandsForAgents } from "../skill-commands.js";
import {
  buildCommandsMessage,
  buildCommandsMessagePaginated,
  buildHelpMessage,
} from "../status.js";
import { buildContextReply } from "./commands-context-report.js";
import { buildExportSessionReply } from "./commands-export-session.js";
import { buildStatusReply } from "./commands-status.js";
import { defineTextCommand } from "./text-command.js";

export const handleHelpCommand = defineTextCommand({
  name: "/help",
  reply: async (params) => ({ text: buildHelpMessage(params.cfg) }),
});

export const handleCommandsListCommand = defineTextCommand({
  name: "/commands",
  reply: async (params) => {
    const skillCommands =
      params.skillCommands ??
      listSkillCommandsForAgents({
        cfg: params.cfg,
        agentIds: params.agentId ? [params.agentId] : undefined,
      });
    const surface = params.ctx.Surface;
    if (surface !== "telegram") {
      return { text: buildCommandsMessage(params.cfg, skillCommands, { surface }) };
    }

    const result = buildCommandsMessagePaginated(params.cfg, skillCommands, {
      page: 1,
      surface,
    });
    if (result.totalPages <= 1) {
      return { text: result.text };
    }
    return {
      text: result.text,
      channelData: {
        telegram: {
          buttons: buildCommandsPaginationKeyboard(
            result.currentPage,
            result.totalPages,
            params.agentId,
          ),
        },
      },
    };
  },
});

export function buildCommandsPaginationKeyboard(
  currentPage: number,
  totalPages: number,
  agentId?: string,
): Array<Array<{ text: string; callback_data: string }>> {
  const buttons: Array<{ text: string; callback_data: string }> = [];
  const suffix = agentId ? `:${agentId}` : "";

  if (currentPage > 1) {
    buttons.push({
      text: "◀ Prev",
      callback_data: `commands_page_${currentPage - 1}${suffix}`,
    });
  }

  buttons.push({
    text: `${currentPage}/${totalPages}`,
    callback_data: `commands_page_noop${suffix}`,
  });

  if (currentPage < totalPages) {
    buttons.push({
      text: "Next ▶",
      callback_data: `commands_page_${currentPage + 1}${suffix}`,
    });
  }

  return [buttons];
}

export const handleStatusCommand = defineTextCommand({
  name: "/status",
  requested: (params) => params.directives.hasStatusDirective,
  reply: (params) =>
    buildStatusReply({
      cfg: params.cfg,
      command: params.command,
      sessionEntry: params.sessionEntry,
      sessionKey: params.sessionKey,
      sessionScope: params.sessionScope,
      provider: params.provider,
      model: params.model,
      contextTokens: params.contextTokens,
      resolvedThinkLevel: params.resolvedThinkLevel,
      resolvedVerboseLevel: params.resolvedVerboseLevel,
      resolvedReasoningLevel: params.resolvedReasoningLevel,
      resolvedElevatedLevel: params.resolvedElevatedLevel,
      resolveDefaultThinkingLevel: params.resolveDefaultThinkingLevel,
      isGroup: params.isGroup,
      defaultGroupActivation: params.defaultGroupActivation,
      mediaDecisions: params.ctx.MediaUnderstandingDecisions,
    }),
});

export const handleContextCommand = defineTextCommand({
  name: "/context",
  acceptsArgs: true,
  reply: (params) => buildContextReply(params),
});

export const handleExportSessionCommand = defineTextCommand({
  name: "/export-session",
  aliases: ["/export"],
  acceptsArgs: true,
  reply: (params) => buildExportSessionReply(params),
});

export const handleWhoamiCommand = defineTextCommand({
  name: "/whoami",
  reply: async (params) => {
    const senderId = params.ctx.SenderId ?? "";
    const senderUsername = params.ctx.SenderUsername ?? "";
    const lines = ["🧭 Identity", `Channel: ${params.command.channel}`];
    if (senderId) {
      lines.push(`User id: ${senderId}`);
    }
    if (senderUsername) {
      const handle = senderUsername.startsWith("@") ? senderUsername : `@${senderUsername}`;
      lines.push(`Username: ${handle}`);
    }
    if (params.ctx.ChatType === "group" && params.ctx.From) {
      lines.push(`Chat: ${params.ctx.From}`);
    }
    if (params.ctx.MessageThreadId != null) {
      lines.push(`Thread: ${params.ctx.MessageThreadId}`);
    }
    if (senderId) {
      lines.push(`AllowFrom: ${senderId}`);
    }
    return { text: lines.join("\n") };
  },
});
