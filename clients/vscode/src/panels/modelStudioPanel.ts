import * as vscode from "vscode";
import type { DatasetRow } from "@builderforce/model-artifact";
import type { StudioLocalEvalOutcome, StudioLocalEvalRequest, StudioLocalEvaluator } from "@builderforce/model-studio/host/engines";
import { activeWorkspaceRole, getTenantJwt, onSessionChange } from "../bfApi";
import { getBaseUrl, getWebBaseUrl, SECRET_KEY } from "../gateway/gateway";
import { authLabels } from "../auth/authLabels";
import { getSelectedProject } from "../project/projectState";
import { saveDialogUri } from "../attachments/hostAttachmentDownload";
import { messageOf } from "../shared/messageOf";
import { isLightTheme } from "./canvasHostActions";
import { hostLog } from "../host/hostLog";
import { createSaveFolders } from "./modelStudioSaveFolder";
import { saveFolderPortOf, streamTargetOf } from "./modelStudioSaveTargets";
import { createStreamSaveSessions } from "./modelStudioStreamSave";
import { WebviewPanelBase, type WebviewInbound } from "./webviewShared";
import { MODEL_STUDIO_ROLE_FRAME, type ModelStudioRoleFrame } from "./bridgeProtocol";

/**
 * The Model Studio as an editor panel (docs/specs/own-model.md §5, UP-G006): the SAME
 * `@builderforce/model-studio` the web workspace mounts, rendered by the bundled webview's
 * `modelStudio` screen. The webview talks to the gateway over its bearer fetch; the host owns
 * only what a webview cannot do — mint the token, read the Teach recordings (the
 * `teach-recordings` dataset source, OWN-G008) and save a download to disk: one file through the
 * save dialog, or a multi-file export into one folder (`saveFolderOpen` / `saveFolderFile` /
 * `saveFolderDiscard`), each large file streamed in chunks to any target the editor can write.
 *
 * Opened by `builderforce.openModelStudio` (`{ tab? }`), which the AI project types run
 * (`packages/ide-templates/src/projectTypes.ts`). One panel: a second open reveals it on the tab asked for.
 */

/** The command's argument. The tab is checked by the webview against the Studio's own tab list. */
export interface OpenModelStudioArgs {
  tab?: string;
}

/** Who advises the runs of a coached Studio. `close` ends what the coach is still doing when the panel goes. */
export interface StudioCoach {
  id: string;
  label: string;
  recommend: (summary: string) => Promise<string>;
  close?: () => void;
}

/** The refusal of a folder save whose folder is missing or no longer open. */
const unknownFolderMessage = (): string => vscode.l10n.t("That folder is no longer open for saving. Export again.");

interface ModelStudioInbound extends WebviewInbound {
  summary?: string;
  filename?: string;
  base64?: string;
  /** A streamed save's session (`modelStudio.saveFileOpen` / `saveFolderFile` answer it). */
  sessionId?: string;
  /** `modelStudio.saveFileClose`: discard the part file, never keep it — the webview's verifier
   *  failed, the download dropped, or the export was cancelled. */
  abort?: boolean;
  /** A folder save's folder (`modelStudio.saveFolderOpen` answers it). */
  folderId?: string;
  /** `modelStudio.saveFolderFile`: the manifest path of the file, `/`-separated. */
  path?: unknown;
  /** `modelStudio.localEval`: the held-out run the Studio asks the host's native engine for. */
  request?: StudioLocalEvalRequest;
}

export class ModelStudioPanel extends WebviewPanelBase<ModelStudioInbound> {
  private static current: ModelStudioPanel | undefined;
  /** The Teach recordings as rows (`registerExperience`), bound once at activation. */
  private static teachRows: (() => Promise<DatasetRow[]>) | undefined;
  /** The native local evaluator (`hostBfi/localEvaluatorHost.ts`), bound once at activation. */
  private static localEvaluator: StudioLocalEvaluator | undefined;

  private tab: string | undefined;
  /** The local evaluation in flight; closing the panel aborts it (a record is never posted for a Studio that is gone). */
  private localEvalAbort: AbortController | undefined;
  /** Streamed saves in flight (a large artifact, chunk by chunk); an abort's failure goes to the host log. */
  private readonly streamSaves = createStreamSaveSessions({
    report: hostLog,
    closedMessage: vscode.l10n.t("The save was cancelled because Model Studio closed."),
  });
  /** The folders chosen for multi-file exports, each streaming into {@link streamSaves}. */
  private readonly saveFolders = createSaveFolders(this.streamSaves, {
    report: hostLog,
    unsafePath: (path) => vscode.l10n.t("The file path {0} cannot be saved: it leaves the chosen folder.", path),
    unknownFolder: unknownFolderMessage,
  });

  private constructor(ctx: vscode.ExtensionContext, tab: string | undefined, private readonly coach?: StudioCoach) {
    super(ctx, { viewType: coach ? "builderforce.trainingCoach" : "builderforce.modelStudio", localOnly: !!coach, title: vscode.l10n.t("Model Studio"), htmlTitle: vscode.l10n.t("Model Studio") });
    this.tab = tab;
  }

  /** A separate, tokenless panel. Never replace an open project's Studio or interrupt its worker. */
  static coached(ctx: vscode.ExtensionContext, coach: StudioCoach) {
    return new ModelStudioPanel(ctx, undefined, coach);
  }

  static useTeachRows(source: () => Promise<DatasetRow[]>): void {
    ModelStudioPanel.teachRows = source;
  }

  static useLocalEvaluator(evaluator: StudioLocalEvaluator | undefined): void {
    ModelStudioPanel.localEvaluator = evaluator;
  }

  /** The open Studio (if any) re-reads and re-sends its workspace role (a workspace switch or a sign-out moved it). */
  static refreshOpenRole(): void {
    void ModelStudioPanel.current?.sendRole();
  }

  /** Open (or reveal) the Studio on `args.tab`. */
  static open(ctx: vscode.ExtensionContext, args?: OpenModelStudioArgs): ModelStudioPanel {
    const tab = typeof args?.tab === "string" ? args.tab : undefined;
    const existing = ModelStudioPanel.current;
    if (existing) {
      existing.tab = tab ?? existing.tab;
      existing.panel.reveal();
      void existing.sendInit();
      return existing;
    }
    ModelStudioPanel.current = new ModelStudioPanel(ctx, tab);
    return ModelStudioPanel.current;
  }

  protected async onMessage(msg: ModelStudioInbound): Promise<void> {
    switch (msg.type) {
      case "ready":
        await this.sendInit();
        return;
      case "modelStudio.coach":
        await this.answer(msg.id, async () => this.coach?.recommend(msg.summary ?? "") ?? "");
        return;
      case "modelStudio.teachRows":
        if (this.coach) { this.respond(msg.id, true, []); return; }
        await this.answerTeachRows(msg.id);
        return;
      case "modelStudio.localEval":
        await this.answerLocalEval(msg.id, msg.request);
        return;
      default:
        await this.onExport(msg);
    }
  }

  private async onExport(msg: ModelStudioInbound): Promise<void> {
    switch (msg.type) {
      case "modelStudio.saveFile":
        await this.saveFile(msg);
        return;
      case "modelStudio.saveFileOpen":
        await this.answer(msg.id, async () => {
          const target = await this.pickTarget(msg.filename);
          if (!target) return { saved: false };
          // A local file streams into a part file beside it; any other target into a temp part file copied over it on close.
          return { sessionId: await this.streamSaves.open(streamTargetOf(target)) };
        });
        return;
      case "modelStudio.saveFolderOpen":
        await this.answer(msg.id, async () => {
          const picked = await vscode.window.showOpenDialog({
            canSelectFolders: true,
            canSelectFiles: false,
            canSelectMany: false,
            openLabel: vscode.l10n.t("Save here"),
          });
          const folder = picked?.[0];
          return folder ? { folderId: this.saveFolders.add(saveFolderPortOf(folder)) } : { cancelled: true };
        });
        return;
      case "modelStudio.saveFolderFile":
        await this.answer(msg.id, async () => {
          if (!msg.folderId) throw new Error(unknownFolderMessage());
          return { sessionId: await this.saveFolders.openFile(msg.folderId, msg.path) };
        });
        return;
      case "modelStudio.saveFolderClose":
        await this.answer(msg.id, async () => {
          if (msg.folderId) this.saveFolders.forget(msg.folderId);
          return {};
        });
        return;
      case "modelStudio.saveFolderDiscard":
        await this.answer(msg.id, async () => {
          if (msg.folderId) await this.saveFolders.discard(msg.folderId);
          return {};
        });
        return;
      case "modelStudio.saveFileChunk":
        await this.answer(msg.id, async () => {
          if (!msg.sessionId || typeof msg.base64 !== "string") throw new Error(vscode.l10n.t("Nothing to save."));
          await this.streamSaves.write(msg.sessionId, new Uint8Array(Buffer.from(msg.base64, "base64")));
          return {};
        });
        return;
      case "modelStudio.saveFileClose":
        await this.answer(msg.id, async () => {
          if (!msg.sessionId) throw new Error(vscode.l10n.t("Nothing to save."));
          return { saved: await this.streamSaves.close(msg.sessionId, msg.abort === true) };
        });
        return;
    }
  }

  protected onDispose(): void {
    this.localEvalAbort?.abort();
    this.coach?.close?.();
    if (ModelStudioPanel.current === this) ModelStudioPanel.current = undefined;
    // Open saves first, then every folder export's files: a half export is never left behind. Each failure is reported.
    void this.streamSaves.abortAll().then(() => this.saveFolders.discardAll());
  }

  /** Respond with `work()`'s answer, or its failure's message. */
  private async answer(id: string | undefined, work: () => Promise<unknown>): Promise<void> {
    try {
      this.respond(id, true, await work());
    } catch (error) {
      this.respond(id, false, undefined, messageOf(error));
    }
  }

  /** The person's save target for `filename`, or undefined when they cancel. */
  private async pickTarget(filename: string | undefined): Promise<vscode.Uri | undefined> {
    if (!filename) throw new Error(vscode.l10n.t("Nothing to save."));
    return vscode.window.showSaveDialog({ defaultUri: saveDialogUri(filename), saveLabel: vscode.l10n.t("Save") });
  }

  /**
   * `modelStudio.localEval`: the refusal is DATA, not a bridge error — the Studio renders the
   * outcome's code through its own catalogs, so an unbound evaluator (no native engine here)
   * answers `engine_unavailable` rather than failing the request. The run is tied to the
   * panel's life: closing the Studio aborts it, so no record lands for a Studio that is gone.
   * A second request while one runs reuses the in-flight signal — the evaluator answers it
   * `busy` (single-flight) and the real run stays abortable.
   */
  private async answerLocalEval(id: string | undefined, request: StudioLocalEvalRequest | undefined): Promise<void> {
    const evaluator = ModelStudioPanel.localEvaluator;
    if (!evaluator || !request) {
      const refusal: StudioLocalEvalOutcome = { ok: false, code: "engine_unavailable" };
      this.respond(id, true, refusal);
      return;
    }
    const abort = this.localEvalAbort ?? new AbortController();
    this.localEvalAbort = abort;
    try {
      await this.answer(id, () => evaluator.evaluate(request, abort.signal));
    } finally {
      if (this.localEvalAbort === abort) this.localEvalAbort = undefined;
    }
  }

  private async answerTeachRows(id: string | undefined): Promise<void> {
    const source = ModelStudioPanel.teachRows;
    if (!source) {
      this.respond(id, false, undefined, vscode.l10n.t("Teach recordings are not available in this window."));
      return;
    }
    try {
      this.respond(id, true, await source());
    } catch (error) {
      this.respond(id, false, undefined, messageOf(error));
    }
  }

  private async saveFile(msg: ModelStudioInbound): Promise<void> {
    if (!msg.filename || typeof msg.base64 !== "string") {
      this.respond(msg.id, false, undefined, vscode.l10n.t("Nothing to save."));
      return;
    }
    const base64 = msg.base64;
    await this.answer(msg.id, async () => {
      const target = await this.pickTarget(msg.filename);
      if (!target) return { saved: false };
      await vscode.workspace.fs.writeFile(target, new Uint8Array(Buffer.from(base64, "base64")));
      return { saved: true };
    });
  }

  /**
   * The person's role in the active workspace as a `modelStudio.role` frame: the Studio disables
   * (never hides) what the role cannot do, e.g. Evaluate or Register for a viewer; unknown ⇒ absent ⇒ enabled.
   * A network read, so it FOLLOWS `init` and never delays it. A failed read is reported and sends unknown.
   */
  private async sendRole(): Promise<void> {
    let tenantRole: string | undefined;
    try {
      const signedIn = !!(await this.ctx.secrets.get(SECRET_KEY));
      tenantRole = signedIn ? await activeWorkspaceRole(this.ctx.secrets) : undefined;
    } catch (error) {
      hostLog(`[model-studio] The workspace role could not be read: ${messageOf(error)}`);
    }
    if (this.isDisposed) return;
    const frame: ModelStudioRoleFrame = { type: MODEL_STUDIO_ROLE_FRAME, ...(tenantRole ? { tenantRole } : {}) };
    this.post(frame);
  }

  private async session() {
    if (this.coach) {
      const { id, label } = this.coach;
      return { signedIn: false, token: null, project: undefined, trainingCoach: { id, label } };
    }
    const signedIn = !!(await this.ctx.secrets.get(SECRET_KEY));
    const token = signedIn ? ((await getTenantJwt(this.ctx.secrets)) ?? null) : null;
    return { signedIn, token, project: getSelectedProject() };
  }

  private async sendInit(): Promise<void> {
    const session = await this.session();
    if (this.isDisposed) return;
    this.post({
      type: "init",
      view: "modelStudio",
      modelStudioTab: this.tab,
      ...session,
      baseUrl: getBaseUrl(),
      hasWorkspace: !!vscode.workspace.workspaceFolders?.[0],
      webOrigin: getWebBaseUrl(),
      extensionVersion: this.ctx.extension.packageJSON.version as string,
      colorTheme: isLightTheme() ? "light" : "dark",
      canManage: false,
      tools: [],
      labels: { ...authLabels(), "canvas.locale": vscode.env.language },
    });
    // The role follows as its own frame once read: `init` never waits on the network.
    if (!this.coach) void this.sendRole();
  }
}

/** Register `builderforce.openModelStudio` and bind the Teach recordings source and the local evaluator. */
export function registerModelStudio(context: vscode.ExtensionContext, teachRows: () => Promise<DatasetRow[]>, localEvaluator?: StudioLocalEvaluator): void {
  ModelStudioPanel.useTeachRows(teachRows);
  ModelStudioPanel.useLocalEvaluator(localEvaluator);
  // A workspace switch (or a sign-out) moves the role: an open Studio re-reads it, so its gates follow.
  onSessionChange(() => ModelStudioPanel.refreshOpenRole());
  context.subscriptions.push(
    vscode.commands.registerCommand("builderforce.trainingCoach", async (mode?: unknown) => {
      const { trainingCoach } = await import("../trainingCoach");
      await trainingCoach(context, mode);
    }),
    vscode.commands.registerCommand("builderforce.openModelStudio", (args?: OpenModelStudioArgs) => {
      ModelStudioPanel.open(context, args);
    }),
  );
}
