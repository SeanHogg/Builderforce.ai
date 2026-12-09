import * as vscode from "vscode";
import { composerCommandName, persistableReply, replyText } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { SCAN_COMMAND_ID, SCAN_FIX_COMMAND_ID } from "@builderforce/composer-commands";
import type { BrainRunHost } from "../brain/brainRunHost";
import { sessionUpdateWriter } from "../acp/acpTurnMapping";
import { chatPromptBlocks } from "../acp/chatPromptBlocks";
import { agentRuntimeTransport, type AgentRuntimeTransport } from "../acp/agentRuntimeSettings";
import { localAgentServices } from "../agents/localAgentServices";
import { BUILDERFORCE_AGENT_ID } from "../agents/localAgentTypes";
import { createBuilderForceTurn } from "./builderforceTurn";
import { priorAcpSessionId, priorBrainChatId } from "./participantSession";
import { signalOfToken, type TurnSink } from "./turnSink";

/** One chat-session request, run by whichever agent runtime the transport setting picks. */
type ChatTurn = (
  request: vscode.ChatRequest,
  history: vscode.ChatContext["history"],
  stream: TurnSink,
  signal: AbortSignal,
) => Promise<vscode.ChatResult>;

/**
 * The chat-session tab's request handler: a thin adapter from VS Code's chat request (history, stream, cancellation) to the ONE
 * BuilderForce turn. It owns no turn logic - it names the chat the session already is (the id carried in its history) and hands
 * the response stream over as the turn's sink. WHERE the turn runs is a strategy picked from `builderforce.agentRuntime.transport`
 * at each request (so a changed setting applies to the next request): the in-process turn (`builderforceTurn.ts`, the default) or
 * the opt-in ACP runtime (`acp/acpRuntimeClient.ts`). Each strategy is built on first use.
 */
export function createBuilderForceHandler(ctx: vscode.ExtensionContext, runHost: BrainRunHost): vscode.ChatRequestHandler {
  const strategies: Record<AgentRuntimeTransport, () => ChatTurn> = {
    inProcess: once(() => inProcessTurn(ctx, runHost)),
    acp: once(() => acpTurn(ctx)),
  };
  return async (request, context, stream, token) => {
    const cancel = signalOfToken(token);
    try {
      const name = composerCommandName(request.prompt);
      if (name === SCAN_COMMAND_ID || name === SCAN_FIX_COMMAND_ID) {
        if (cancel.signal.aborted) return {};
        const { composerCommandHost } = await import("../composerCommands/host");
        const result = await composerCommandHost(ctx).handle(request.prompt);
        if (result.handled) {
          const text = replyText(persistableReply(result.reply));
          stream.markdown(new vscode.MarkdownString().appendText(text));
          return {};
        }
      }
      return await strategies[agentRuntimeTransport()]()(request, context.history, stream, cancel.signal);
    } finally {
      cancel.dispose();
    }
  };
}

/** The extension's own run host drives the turn. */
function inProcessTurn(ctx: vscode.ExtensionContext, runHost: BrainRunHost): ChatTurn {
  const runTurn = createBuilderForceTurn(ctx, runHost);
  return async (request, history, stream, signal) => {
    const result = await runTurn({ prompt: request.prompt, priorChatId: priorBrainChatId(history), references: request.references, signal }, stream);
    // The chat id rides the result metadata so the NEXT turn of this session resolves the same conversation (see priorBrainChatId).
    return result.brainChatId == null ? {} : { metadata: { brainChatId: result.brainChatId } };
  };
}

/**
 * A BuilderForce agent runtime spawned as an ACP server drives the turn: the shared agent pool's `builderforce` agent (ONE process
 * per workspace folder, started on the first turn and disposed with the extension), approvals asked through the editor's modal.
 */
function acpTurn(ctx: vscode.ExtensionContext): ChatTurn {
  const { pool } = localAgentServices(ctx);
  return async (request, history, stream, signal) => {
    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!cwd) {
      stream.markdown(`**${vscode.l10n.t("Error:")}** ${vscode.l10n.t("Open a folder to run BuilderForce through the ACP runtime.")}`);
      return {};
    }
    const { sessionId } = await pool.runTurn(
      BUILDERFORCE_AGENT_ID,
      cwd,
      { prompt: chatPromptBlocks(request.prompt, request.references), sessionId: priorAcpSessionId(history), signal },
      sessionUpdateWriter(stream),
    );
    // The runtime's session rides the result metadata so the NEXT turn of this chat continues it (see priorAcpSessionId).
    return { metadata: { acpSessionId: sessionId } };
  };
}

/** `make`, run on the first call only. */
function once<T>(make: () => T): () => T {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
}
