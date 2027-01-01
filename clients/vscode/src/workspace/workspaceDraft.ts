import type * as vscode from "vscode";
import * as bfApi from "../bfApi";
import { reportExtensionError } from "../diagnostics/errorReporter";
import { draftBound, giveUpDraft, lastSavedSession, newDraftSession, remember, savedDraft, takeUpDraft, type WorkspaceCanvasSession } from "./workspaceSession";
import type { BrainInbound } from "./workspaceSurfaceTypes";

/** The panel a draft is shown in. */
export interface DraftPanel {
  session(): WorkspaceCanvasSession | undefined;
  /** Shows another session from now on. */
  show(session: WorkspaceCanvasSession): void;
  respond(id: string | undefined, ok: boolean, result?: unknown): void;
}

const openDrafts = new Set<WorkspaceDraft>();
/** What this window's drafts became, by the id the host gave them. */
const taken = new Map<string, WorkspaceCanvasSession>();

/**
 * A PANEL'S LOCAL DRAFT, until it is a saved session.
 *
 * Every panel of a folder is on one draft, but each keeps what is on it in a store of its own. So the panels are brought together here:
 * once the workspace has the draft of one, all of them show it, and a panel with nothing on its draft does not go elsewhere while
 * another has something on theirs. What is on a draft only the webview knows (`useDraftClaim`), which says each step.
 */
export class WorkspaceDraft implements vscode.Disposable {
  /** The draft this panel has something on. */
  private heldId: string | undefined;
  /** The session the webview was last told it can go to. */
  private offered: WorkspaceCanvasSession | undefined;
  /** The draft this panel last left with nothing on it, and the session it went to. */
  private left: { draft: WorkspaceCanvasSession; next: WorkspaceCanvasSession } | undefined;

  constructor(private readonly ctx: vscode.ExtensionContext, private readonly panel: DraftPanel) {
    openDrafts.add(this);
  }

  private get draft(): WorkspaceCanvasSession | undefined {
    const session = this.panel.session();
    return session && !session.durable ? session : undefined;
  }

  /** Answers the webview's draft messages; false for any other. */
  async handle(msg: BrainInbound): Promise<boolean> {
    switch (msg.type) {
      case "session.lastSaved": {
        this.offered = await this.lastSaved();
        this.panel.respond(msg.id, true, this.offered ? { id: this.offered.id } : null);
        return true;
      }
      case "session.draft":
        await this.step(msg.step, typeof msg.savedId === "string" ? msg.savedId : "");
        return true;
      default:
        return false;
    }
  }

  private async step(step: BrainInbound["step"], savedId: string): Promise<void> {
    if (step === "held") return this.hold();
    const draft = this.draft;
    if (!draft) return;
    if (step === "bound") await draftBound(this.ctx, draft.id);
    else if (step === "new") this.go(draft, await newDraftSession(this.ctx, draft.id));
    else if (step === "left" && this.offered?.id === savedId) {
      if (this.heldId === draft.id) return;
      const left = { draft, next: this.offered };
      this.left = left;
      this.go(draft, left.next);
      await giveUpDraft(this.ctx, draft.id);
      if (this.left === left) await remember(this.ctx, left.next.id);
    } else if (step === "saved" && savedId) {
      const next = await savedDraft(this.ctx, draft, savedId);
      taken.set(draft.id, next);
      for (const other of openDrafts) other.go(draft, next);
    }
  }

  /**
   * Something is on the draft. The webview says so only of the draft on its screen: where the panel has just left that one, this was
   * put on it before the webview heard, and the panel goes back to it.
   */
  private async hold(): Promise<void> {
    const draft = this.draft;
    if (draft) {
      this.heldId = draft.id;
      return;
    }
    const left = this.left;
    if (!left || this.panel.session()?.id !== left.next.id) return;
    this.left = undefined;
    this.heldId = left.draft.id;
    this.panel.show(left.draft);
    await takeUpDraft(this.ctx, left.draft.id);
  }

  /** For as long as the draft is what this panel shows. */
  private go(draft: WorkspaceCanvasSession, next: WorkspaceCanvasSession): void {
    if (this.draft?.id === draft.id) this.panel.show(next);
  }

  /** The session to open instead of a draft with nothing on it. None while another panel has something on that draft: this one waits for it. */
  private async lastSaved(): Promise<WorkspaceCanvasSession | undefined> {
    const draft = this.draft;
    if (!draft) return undefined;
    const last = await lastSavedSession(this.ctx).catch((error: unknown) => {
      // None can be reached: the draft stays, and is worked on.
      void reportExtensionError(error, { operation: "workspace:lastSavedSession", level: "warning" });
      return undefined;
    });
    // Asked after the wait, which another panel's answer can have come in.
    const same = taken.get(draft.id);
    if (same && same.tenantId === bfApi.workspaceTenantId()) return same;
    for (const other of openDrafts) if (other !== this && other.heldId === draft.id && other.draft?.id === draft.id) return undefined;
    return last;
  }

  dispose(): void {
    openDrafts.delete(this);
  }
}
