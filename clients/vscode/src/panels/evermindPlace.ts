import * as vscode from "vscode";
import * as path from "path";
import { stripReasoningScratchpad } from "@builderforce/agent-loop";
import { destinationKey, readProjectMemoryFact, PROJECT_MEMORY_FACT_KIND, writeLocalProjectMemoryFacts, type EntityDestination } from "@builderforce/local-first";
import type { RecallProbe } from "@seanhogg/builderforce-memory-mcp/compaction";
import { canManageActiveWorkspace, invalidateProjectEvermind, projectEvermindHooks } from "../bfApi";
import { SECRET_KEY } from "../gateway/gateway";
import { messageOf } from "../shared/messageOf";
import { getSelectedProject } from "../project/projectState";
import { assertHandled, EVERMIND_HOST_MESSAGES, type EvermindHostMessage } from "./bridgeProtocol";
import type { WorldPanelLink, WorldPanelMessage, WorldPanelPart } from "./worldPanelPart";
import { compactMemoryFiles, compactionTargets, readMemorySource, type CompactRequest } from "../memory/memoryImport";
import { chatAccountDestination } from "../auth/chatAccount";
import { localBrainApplication } from "../localFirst/localFirstStore";
import { platformPolicy } from "../platform/platformPolicy";

type EvermindMessage = { type: EvermindHostMessage; id?: string; version?: number; text?: string; projectId?: number; importId?: string } & CompactRequest;

/**
 * The host side of the project model in the World's Knowledge place. The webview renders the
 * SHARED <EvermindConsole> (the same inspect-and-train surface the web app embeds) and reaches
 * the gateway itself with the token of the World's own `init`; what only the host can do is
 * here: the manager gate, the memory files, the clipboard. See [[evermind-learning-architecture]].
 */
export class EvermindPlace implements WorldPanelPart {
  private pendingMemoryImport?: {
    id: string;
    destination: EntityDestination;
    entries: NonNullable<Awaited<ReturnType<typeof readMemorySource>>>;
  };

  constructor(private readonly ctx: vscode.ExtensionContext, private readonly link: WorldPanelLink) {}

  async handle(message: WorldPanelMessage): Promise<boolean> {
    if (!EVERMIND_HOST_MESSAGES.some((type) => type === message.type)) return false;
    await this.onMessage(message as unknown as EvermindMessage);
    return true;
  }

  private async onMessage(msg: EvermindMessage): Promise<void> {
    switch (msg.type) {
      case "evermind.access":
        await this.access(msg.id);
        break;
      case "evermind.refresh":
        // A refresh the person asked for must not be answered from the 60s head cache —
        // that is the very read they are trying to redo (the toggle they just flipped
        // in the web app). Drop it first so the next chat turn re-resolves too.
        invalidateProjectEvermind();
        this.link.post({ type: "refresh" });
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
        // Exhaustiveness over this place's OWN slice of the bridge vocabulary: add a name to
        // `bridgeProtocol` without a case above and the build fails.
        assertHandled(msg.type);
    }
  }

  /** Whether the person may steer the training, in the workspace they are acting in now. */
  private async access(id: string | undefined): Promise<void> {
    try {
      const signedIn = !!(await this.ctx.secrets.get(SECRET_KEY));
      this.link.respond(id, true, { canManage: signedIn && await canManageActiveWorkspace(this.ctx.secrets) });
    } catch (e) {
      this.link.respond(id, false, undefined, messageOf(e));
    }
  }

  /** Put the diagnostics report on the system clipboard and confirm it in the editor. */
  private async copyText(id: string | undefined, text?: string): Promise<void> {
    try {
      if (!text) { this.respond(id, false, undefined, "nothing to copy"); return; }
      await vscode.env.clipboard.writeText(text);
      // A status message as well as the in-panel confirmation, which can sit below the fold.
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
    this.link.respond(id, ok, result, error);
  }
}
