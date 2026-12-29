import { buildEvermindLabels } from "./evermindLabels";
import * as vscode from "vscode";
import * as path from "path";
import { stripReasoningScratchpad } from "@builderforce/agent-loop";
import { destinationKey, readProjectMemoryFact, PROJECT_MEMORY_FACT_KIND, writeLocalProjectMemoryFacts, type EntityDestination } from "@builderforce/local-first";
import type { RecallProbe } from "@seanhogg/builderforce-memory-mcp/compaction";
import { canManageActiveWorkspace, getTenantJwt, invalidateProjectEvermind, projectEvermindHooks } from "../bfApi";
import { getBaseUrl, SECRET_KEY } from "../gateway/gateway";
import { authLabels } from "../auth/authLabels";
import { messageOf } from "../shared/messageOf";
import { getSelectedProject } from "../project/projectState";
import { renderWebviewHtml } from "./webviewShared";
import { handleSharedHostMessage, respondToWebview } from "./webviewHostBridge";
import { assertHandled, type EvermindHostMessage } from "./bridgeProtocol";
import { compactMemoryFiles, compactionTargets, readMemorySource, type CompactRequest } from "../memory/memoryImport";
import { chatAccountDestination } from "../auth/chatAccount";
import { localBrainApplication } from "../localFirst/localFirstStore";
import { platformPolicy } from "../platform/platformPolicy";

/**
 * The Evermind sidebar view — a bundled-React webview view that renders the SHARED
 * <EvermindConsole> (the same inspect-and-train surface the web app embeds), so a
 * user can inspect what their project's self-learning model has learned and steer
 * its training right in the editor. See [[evermind-learning-architecture]].
 *
 * Unlike the Brain chat (an editor PANEL), this lives IN the activity-bar sidebar
 * beside Sessions / Project & Tasks / Inbox / Insights. The React app reaches the
 * gateway directly over the webview's bearer fetch (CORS allows the
 * `vscode-webview://` origin); the host's only jobs are minting the tenant token,
 * resolving the manager gate, and scoping to the active project (re-pushing `init`
 * on a project switch — the same contract the Brain panel uses).
 */
export class EvermindViewProvider implements vscode.WebviewViewProvider {
  static readonly viewType = "builderforce.evermind";
  private view: vscode.WebviewView | undefined;
  private pendingMemoryImport?: {
    id: string;
    destination: EntityDestination;
    entries: NonNullable<Awaited<ReturnType<typeof readMemorySource>>>;
  };

  constructor(private readonly ctx: vscode.ExtensionContext) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.ctx.extensionUri, "media")],
    };
    // Listener BEFORE html: the bundled app posts `ready` at module load. Setting
    // html first races that message and drops it — after sign-in the view often
    // resolves for the first time exactly then, and a lost `ready` left Evermind
    // stuck on the sign-in wall while the host toast already said "signed in".
    view.webview.onDidReceiveMessage((m) => void this.onMessage(m as { type?: string; id?: string }));
    view.webview.html = renderWebviewHtml(view.webview, this.ctx, { title: "Project model" });
    // Re-pull when the view regains visibility (a token may have refreshed while hidden).
    view.onDidChangeVisibility(() => { if (view.visible) void this.sendInit(); });
    view.onDidDispose(() => {
      if (this.view !== view) return;
      this.view = undefined;
      this.pendingMemoryImport = undefined;
    });
    // Don't rely solely on `ready`: push init as soon as the host has a webview, so a
    // post-login reveal still auths even if the webview's ready frame was delayed.
    void this.sendInit();
  }

  /** Re-push init (token / project / manager gate) to the live view — on project
   *  switch and sign-in/out, mirroring refreshWorkspaceSurfaces. No-op when not resolved. */
  refresh(): void {
    void this.sendInit();
  }

  /** Ask the live view to reload its data in place — driven by the view's title-bar
   *  refresh action (the relocated inline `↻`). No-op when the view isn't resolved. */
  triggerRefresh(): void {
    // A refresh the person asked for must not be answered from the 60s head cache —
    // that is the very read they are trying to redo (the toggle they just flipped
    // in the web app). Drop it first so the next chat turn re-resolves too.
    invalidateProjectEvermind();
    void this.view?.webview.postMessage({ type: "refresh" });
  }

  private async onMessage(msg: { type?: string; id?: string; version?: number; text?: string; projectId?: number; importId?: string } & CompactRequest): Promise<void> {
    // `token.refresh` and `signin` are host-owned on EVERY surface and answered by
    // the shared bridge, so this view and the panel base cannot disagree about them
    // (they had already diverged on whether a success carries an `error` key).
    if (await handleSharedHostMessage(this.ctx, this.view?.webview, msg, this.view)) return;
    switch (msg.type) {
      case "ready":
        await this.sendInit();
        break;
      // Import step 1 — let the user pick a memory SOURCE (a builderforce-memory JSON
      // snapshot or a Claude Code auto-memory folder); read + parse it and hand the
      // webview the learnable entries, each tagged with the file it came from
      // (already-stubbed ones are excluded so re-import is idempotent). The FILE touch
      // lives here because only the host has fs.
      case "evermind.pickMemory":
        await this.pickMemory(msg.id, msg.projectId);
        break;
      // Import step 3 — after the gateway absorbed the entries, rewrite THOSE to terse
      // stubs in place (preserving every other field), recovering the context they ate.
      // The request carries one group PER SOURCE FILE, because a markdown memory
      // directory holds each absorbed fact in its own file.
      case "evermind.compactMemory":
        await this.compactMemory(msg.id, msg, msg.version, msg.importId);
        break;
      // Diagnostics export. The clipboard write happens on the HOST because a webview is
      // not reliably granted the Clipboard API — `vscode.env.clipboard` always works,
      // and a copy button that silently fails is worse than none (the operator walks
      // away believing they have the report).
      case "evermind.copyText":
        await this.copyText(msg.id, msg.text);
        break;
      default:
        // Exhaustiveness over this view's OWN slice of the bridge vocabulary: once
        // every `EvermindHostMessage` has a case above, the narrowed type here is
        // `never` and this compiles. Add a name to `bridgeProtocol` without a case
        // and the build fails — rather than the message being silently dropped,
        // which is what an untyped `default: break` did.
        assertHandled(msg.type as Exclude<EvermindHostMessage, "evermind.pickMemory" | "evermind.compactMemory" | "evermind.copyText">);
    }
  }

  /** Put the diagnostics report on the system clipboard and confirm it in the editor. */
  private async copyText(id: string | undefined, text?: string): Promise<void> {
    try {
      if (!text) { this.respond(id, false, undefined, "nothing to copy"); return; }
      await vscode.env.clipboard.writeText(text);
      // A toast as well as the in-panel confirmation: the sidebar is narrow and the
      // status line can sit below the fold.
      void vscode.window.setStatusBarMessage(vscode.l10n.t("Project model diagnostics copied to the clipboard."), 4000);
      this.respond(id, true, null);
    } catch (e) {
      this.respond(id, false, undefined, messageOf(e));
    }
  }

  /** Open a memory source, parse it, and return `{ path, fileName, entries:[{key,text,prompt?,path}] }`
   *  — or `null` (a plain no-op) when the user cancels the picker. Each entry carries its OWN
   *  source path: a JSON snapshot yields one shared path, a Claude Code memory directory yields
   *  one path per fact, and everything downstream is written against that single shape. */
  private async pickMemory(id: string | undefined, projectId?: number): Promise<void> {
    try {
      const account = chatAccountDestination();
      const destination = account?.kind === "bound" && Number.isSafeInteger(projectId) && projectId! > 0
        && platformPolicy().allows("synchronize") === true ? { ...account, projectId: String(projectId) } : undefined;
      this.pendingMemoryImport = undefined;
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        canSelectFiles: true,
        // A Claude Code auto-memory is a FOLDER. Where the platform's native dialog
        // cannot offer files and folders at once, its `MEMORY.md` index is the
        // file-shaped way in — `readMemorySource` accepts either.
        canSelectFolders: true,
        openLabel: vscode.l10n.t("Import"),
        title: vscode.l10n.t("Import agent memory (JSON snapshot or memory folder)"),
        filters: {
          [vscode.l10n.t("Agent memory (snapshot or MEMORY.md)")]: ["json", "md"],
          [vscode.l10n.t("All files")]: ["*"],
        },
      });
      const uri = picked?.[0];
      if (!uri) { this.respond(id, true, null); return; }
      const entries = await readMemorySource(uri.fsPath);
      if (!entries) {
        this.respond(id, false, undefined, vscode.l10n.t("Unrecognized file — expected a builderforce-memory JSON snapshot (an array of {{ key, content }} entries), or a Claude Code memory folder of *.md facts."));
        return;
      }
      const importId = destination ? crypto.randomUUID() : undefined;
      if (destination && importId) this.pendingMemoryImport = { id: importId, destination, entries };
      this.respond(id, true, { path: uri.fsPath, fileName: path.basename(uri.fsPath), entries, importId });
    } catch (e) {
      this.respond(id, false, undefined, messageOf(e));
    }
  }

  /** Rewrite each absorbed entry's body to a `[absorbed→Evermind vN] …` stub, in place,
   *  preserving all other fields — across EVERY source file the import touched — but only
   *  the entries the project Evermind PROVES it learned, each archived before it is
   *  stubbed (`compactMemoryFiles`). Returns `{ compacted, bytesSaved, skipped }`. */
  private async compactMemory(id: string | undefined, req: CompactRequest, version?: number, importId?: string): Promise<void> {
    try {
      let targets = compactionTargets(req);
      let projectId = getSelectedProject()?.id;
      if (importId) {
        const pending = this.pendingMemoryImport;
        const account = chatAccountDestination();
        if (!pending || pending.id !== importId || pending.destination.kind !== "bound" || account?.kind !== "bound"
          || destinationKey({ ...account, projectId: pending.destination.projectId }) !== destinationKey(pending.destination)) {
          throw new Error(vscode.l10n.t("The memory import destination changed. Pick the source again."));
        }
        projectId = Number(pending.destination.projectId);
        const approved = new Map(targets.map((target) => [target.path, target.keys]));
        const allowed = new Map<string, Set<string>>();
        const changes = new Map<string, { key: string; statement: string }>();
        for (const entry of pending.entries) {
          if (!entry.path || !approved.get(entry.path)?.has(entry.key)) continue;
          const fact = readProjectMemoryFact({ kind: PROJECT_MEMORY_FACT_KIND, key: entry.key.trim(), statement: stripReasoningScratchpad(entry.text) }, false);
          if (!fact?.statement) continue;
          changes.set(fact.key, { key: fact.key, statement: fact.statement });
          const keys = allowed.get(entry.path) ?? new Set<string>();
          keys.add(entry.key);
          allowed.set(entry.path, keys);
        }
        const local = localBrainApplication(this.ctx);
        await writeLocalProjectMemoryFacts(local.store, {
          destination: pending.destination, deviceId: local.deviceId, changes: [...changes.values()], occurredAt: new Date().toISOString(),
        });
        targets = [...allowed].map(([path, keys]) => ({ path, keys }));
      }
      // No targets is not an error — the gateway absorbed nothing, so there is nothing
      // to stub. The import reports "compacted 0" exactly as it did before.
      const outcome = await compactMemoryFiles(targets, typeof version === "number" ? version : 0, this.evermindProbe(projectId));
      if (!outcome.ok) { this.respond(id, false, undefined, vscode.l10n.t("Could not re-read the memory file to compact it.")); return; }
      if (this.pendingMemoryImport?.id === importId) this.pendingMemoryImport = undefined;
      this.respond(id, true, { compacted: outcome.compacted, bytesSaved: outcome.bytesSaved, skipped: outcome.skipped });
    } catch (e) {
      this.respond(id, false, undefined, messageOf(e));
    }
  }

  /**
   * The recall probe compaction proves absorption with: the generated question put to the
   * active project's Evermind through the same memory-first answer route every chat turn
   * uses (`projectEvermindHooks`), with `toolsAvailable: false` so the SSM leg may answer.
   * No project ⇒ no probe ⇒ nothing is stubbed (a fact is never compacted on faith).
   */
  private evermindProbe(projectId?: number): RecallProbe | null {
    const answer = projectId ? projectEvermindHooks(this.ctx.secrets, projectId).answer : undefined;
    if (!answer) return null;
    return { answer: async (question) => (await answer(question, { toolsAvailable: false, probe: true }))?.text ?? null };
  }

  private respond(id: string | undefined, ok: boolean, result?: unknown, error?: string): void {
    respondToWebview(this.view?.webview, id, ok, result, error);
  }

  /** Hand the React app its config: gateway URL, tenant token, active project, the
   *  manager gate, and the localized label bundle — with `view:'evermind'` so the
   *  shared bundle renders the Evermind console. */
  private async sendInit(): Promise<void> {
    const view = this.view;
    if (!view) return;
    const signedIn = !!(await this.ctx.secrets.get(SECRET_KEY));
    const token = signedIn ? ((await getTenantJwt(this.ctx.secrets)) ?? null) : null;
    const canManage = signedIn ? await canManageActiveWorkspace(this.ctx.secrets) : false;
    // The view closed (or was re-resolved) during the awaits: its `webview` getter throws.
    if (this.view !== view) return;
    void view.webview.postMessage({
      type: "init",
      view: "evermind",
      baseUrl: getBaseUrl(),
      token,
      signedIn,
      hasWorkspace: !!vscode.workspace.workspaceFolders?.[0],
      project: getSelectedProject(),
      canManage,
      tools: [],
      labels: { ...authLabels(), ...buildEvermindLabels() },
    });
  }
}
