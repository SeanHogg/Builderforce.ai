import * as vscode from "vscode";
import { getCurrentUserId } from "../bfApi";
import { logLine } from "../diagnostics/errorReporter";
import { turnLimbicBlock } from "../memory/personalityLimbic";
import { confirmChatDelete } from "../chat/chatDeletion";
import { detectPendingDiff } from "../git/gitChanges";
import { setSelectedModel, setSelectedModelPool } from "../models/modelState";
import { captureFromEditor, openCapturedFile } from "../panels/canvasHostActions";
import { answerNotebookRun } from "../notebook/notebookRequest";
import { pickWorkspaceContext } from "../context/contextPicker";
import { hostAttachmentIngress } from "../host/hostIngress";
import { hostAttachmentDownload } from "../attachments/hostAttachmentDownload";
import type { AttachmentDownloadRequest } from "../attachments/attachmentDownload";
import type { AttachmentIngressRequest } from "../attachments/attachmentIngress";
import { testAccountFromEditor } from "../auth/localAccountTest";
import { handleRunDeltaRequest } from "../runDelta/runDeltaSurface";
import { emitProductEvent } from "../telemetry/productEvents";
import { startComposerJob } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { composerCommandHost } from "../composerCommands/host";
import { COMPOSER_REPLY_FRAME, type ComposerReplyFrame } from "../panels/bridgeProtocol";
import { localBrainApplication } from "../localFirst/localFirstStore";
import { messageOf } from "../shared/messageOf";
import { openSessionNow } from "./openSession";
import type { BrainInbound, SurfaceHandlerEnv } from "./workspaceSurfaceTypes";

/** Answer the webview's request `msg` with whatever `read` resolves, or with the error it threw. */
async function answer(msg: BrainInbound, env: SurfaceHandlerEnv, read: () => Promise<unknown>): Promise<void> {
  try {
    env.respond(msg.id, true, await read());
  } catch (error) {
    env.respond(msg.id, false, undefined, messageOf(error));
  }
}

/** The requests that are one read each, answered with what it resolves. */
const READS = new Map<string | undefined, (msg: BrainInbound, ctx: vscode.ExtensionContext) => Promise<unknown>>([
  // The Visualization panel's before/after rows: the diff text for the same working
  // tree `pendingChanges` lists, re-asked whenever that list moves.
  ["changes.diff", () => detectPendingDiff()],
  // The session the window is in, for a chat that draws no board.
  ["session.open", (_msg, ctx) => openSessionNow(ctx)],
  // The panel's attachments, through the host so they reach the model: a text kept
  // for the turn's inlined block, a binary uploaded with the extension's credential.
  // A refusal (signed out, upload refused) answers with its sentence for the person.
  ["attachment.ingress", (msg, ctx) => hostAttachmentIngress(ctx.secrets).handle(msg as AttachmentIngressRequest)],
  // An attachment's preview → Download: the host fetches the original (with the
  // extension's credential) and saves it where the person chooses.
  ["attachment.download", (msg, ctx) => hostAttachmentDownload(ctx.secrets, msg as AttachmentDownloadRequest)],
]);

/**
 * The workspace surface's request/response messages: each is answered through `env.respond` (a failure
 * answers with its error, never leaves the webview request pending). Returns whether `msg` was one of them.
 */
export async function handleRequestMessage(msg: BrainInbound, env: SurfaceHandlerEnv): Promise<boolean> {
  const { ctx, hooks } = env, read = READS.get(msg.type);
  if (read) {
    await answer(msg, env, async () => read(msg, ctx));
    return true;
  }
  switch (msg.type) {
    // A card's Open code, a held run's release, a chat's stored cards (PRD 41 §C14, §12.5): `runDelta/runDeltaSurface.ts`.
    case "run-delta/open":
    case "run-delta/release":
    case "run-delta/get":
    case "run-delta/prediction-shown":
    case "run-delta/card-opened":
    case "run-delta/resolve":
      await handleRunDeltaRequest(msg.type, msg as unknown as Record<string, unknown>, {
        ...(hooks.runHost ? { runHost: hooks.runHost } : {}),
        openFile: (file, line) => openCapturedFile(file, line ? { startLine: line, startColumn: 1, endLine: line, endColumn: 1 } : undefined),
        emitProductEvent,
        respond: (ok, result, error) => env.respond(msg.id, ok, result, error),
      });
      return true;
    // A repository's run delta history for the panel's history and trend (PRD 41 §C11.3).
    case "run-delta/history":
      await answer(msg, env, async () => {
        const req = msg as BrainInbound & { repo?: unknown; limit?: unknown };
        const rows = typeof req.repo === "string" && req.repo
          ? await hooks.runHost?.runDeltaHistory?.({ repo: req.repo, ...(typeof req.limit === "number" ? { limit: req.limit } : {}) })
          : undefined;
        return rows ?? [];
      });
      return true;
    // A cancelled capture answers null — the canvas treats that as "no change".
    case "canvas.capture":
      try {
        env.respond(msg.id, true, await captureFromEditor(msg.action));
      } catch (error) {
        // Capture failures are user-facing ("open a file first"), so they belong in
        // the editor's own notification channel, not swallowed into the webview.
        const detail = messageOf(error);
        void vscode.window.showWarningMessage(detail);
        env.respond(msg.id, false, undefined, detail);
      }
      return true;
    // A canvas notebook cell (UX-G019): the webview cannot start the web's kernel Worker, so the
    // SAME program runs here, sandboxed (`notebook/hostNotebookKernel.ts`). Answers a cell result.
    case "notebook.run":
      await answer(msg, env, () => answerNotebookRun(ctx.extensionUri.fsPath, msg as unknown as Record<string, unknown>));
      return true;
    // The history list's Delete asks the Sessions tree's modal; the webview deletes.
    case "chat.confirmDelete":
      env.respond(msg.id, true, typeof msg.chatId === "number" && await confirmChatDelete(msg.chatId, typeof msg.title === "string" ? msg.title : ""));
      return true;
    // Connected accounts → Test for an account the editor calls itself: probed from this
    // machine (the webview cannot reach the provider, and the gateway can only through an
    // agent host). Null for any other provider — the webview runs the gateway's Test.
    case "connections.testLocally":
      await answer(msg, env, async () => {
        const provider = typeof msg.provider === "string" ? msg.provider : "";
        return provider ? await testAccountFromEditor(ctx.secrets, provider) : null;
      });
      return true;
    // Composer `/` menu → model choice. The surface owns the LIST (it reads the same
    // gateway surface the QuickPick does), but the CHOICE is host state: it drives
    // every editor chat surface and outlives this one, so it is set here. Setting
    // it fires onModelChange → refresh → a fresh `init`, which is how the menu
    // learns what the pick actually resolved to (entitlement may drop a pin).
    case "model.set":
      // The menu has already moved the mode with the pick (brain-ui `ModelPane`), so
      // only the model is set here — never a second, possibly stale, mode write.
      if (msg.mode === "byo_pool") setSelectedModelPool();
      else setSelectedModel(msg.mode === "model" && typeof msg.model === "string" ? msg.model : undefined);
      return true;
    // Composer `+` menu → "Add context": pick a workspace file (or the active
    // editor selection) and hand its text back so the webview attaches it.
    case "context.pick":
      env.respond(msg.id, true, await pickWorkspaceContext());
      return true;
    // A composer line that may be a `/` command, BEFORE any run starts: run here, never by a model (PRD 31 §W11).
    case "composer.input":
      await answer(msg, env, () =>
        // Acknowledged now; the command's reply is pushed when it finishes (`startComposerJob`).
        startComposerJob({
          line: typeof msg.text === "string" ? msg.text : "",
          ...(typeof msg.chatId === "number" ? { chatId: msg.chatId } : {}),
          ...(typeof msg.jobId === "string" ? { jobId: msg.jobId } : {}),
        }, {
          host: composerCommandHost(ctx),
          post: (reply) => env.post({ type: COMPOSER_REPLY_FRAME, ...reply } satisfies ComposerReplyFrame),
          // The reply is a row of the chat even if this panel is gone by the time the command settles.
          record: (chatId, row) => localBrainApplication(ctx).persistence.sendMessages(chatId, [row]),
          report: logLine,
        }));
      return true;
    // Per-turn LIMBIC parity: the webview round-trips the turn's text here, where the
    // session's personality (signed-in user's id → their tone and setpoints) is cached.
    // The affect is appraised on this machine — no request per turn — so the next turn
    // runs under the SAME limbic layer as the native participant + cloud/on-prem agents.
    // Best-effort: '' on any failure so the run proceeds unaugmented — the failure is logged.
    case "fetchLimbic": {
      let block = "";
      try {
        const userId = (await getCurrentUserId(ctx.secrets)) ?? undefined;
        block = await turnLimbicBlock(ctx.secrets, typeof msg.text === "string" ? msg.text : "", userId ? { userId } : undefined);
      } catch (error) {
        logLine(`[limbic] the affective layer is unavailable for this turn: ${messageOf(error)}`);
      }
      env.respond(msg.id, true, { block });
      return true;
    }
    default:
      return false;
  }
}
