import * as vscode from "vscode";
import type { BrainRunHost } from "../brain/brainRunHost";
import { AcpRuntimeClient } from "../acp/acpRuntimeClient";
import { acpCommand, agentRuntimeTransport, type AgentRuntimeTransport } from "../acp/agentRuntimeSettings";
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
 * A BuilderForce agent runtime spawned as an ACP server drives the turn: ONE runtime for the workspace, started on the first
 * turn and disposed with the extension.
 */
function acpTurn(ctx: vscode.ExtensionContext): ChatTurn {
  let client: AcpRuntimeClient | undefined;
  return async (request, history, stream, signal) => {
    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!cwd) {
      stream.markdown(`**${vscode.l10n.t("Error:")}** ${vscode.l10n.t("Open a folder to run BuilderForce through the ACP runtime.")}`);
      return {};
    }
    if (!client) {
      client = new AcpRuntimeClient(acpCommand, cwd);
      ctx.subscriptions.push(client);
    }
    const { sessionId } = await client.runTurn(
      { prompt: request.prompt, references: request.references, sessionId: priorAcpSessionId(history), signal },
      stream,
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
