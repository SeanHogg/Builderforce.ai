import * as vscode from "vscode";
import { detectPendingChanges, refreshPendingChanges, watchPendingChanges, type PendingChange } from "./gitChanges";

/**
 * "The agent said it changed something; where is it?" A turn edits the workspace through the local tools, so the code on
 * disk moves while the conversation is the only record that it did. This controller counts what is not committed yet (the
 * badge on the BuilderForce icon) and owns the commands that open it: the World's Changes tab lists the files, and staging
 * and committing stay with Source Control.
 *
 * The change set itself comes from `gitChanges`, the same read every other surface uses, so this count and the chat's
 * pending-changes bar cannot disagree.
 */

/**
 * Open ONE changed file the way the editor already knows how: the Git extension's own
 * diff (working tree against HEAD). An untracked file has nothing to diff against, and
 * a host without the Git extension has no such command at all, so both fall back to
 * opening the file itself. A deleted file can only be shown as a diff — if that fails
 * there is nothing on disk to open, and we say so rather than failing silently.
 */
export async function openPendingChange(change: Pick<PendingChange, "path" | "status">): Promise<void> {
  const uri = vscode.Uri.file(change.path);
  if (change.status !== "untracked") {
    try {
      await vscode.commands.executeCommand("git.openChange", uri);
      return;
    } catch {
      // No Git extension, or it declined this resource — fall through to the file.
    }
  }
  try {
    await vscode.commands.executeCommand("vscode.open", uri);
  } catch {
    void vscode.window.showWarningMessage(
      vscode.l10n.t("Could not open {0} — it may already be deleted. Review it in Source Control.", change.path),
    );
  }
}

export class PendingChangesController implements vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  /** The count moved, or was read again. */
  readonly onDidChange = this.changed.event;
  private readonly subs: vscode.Disposable[] = [this.changed];
  private disposed = false;
  private _total = 0;

  constructor(openWorld: (change?: PendingChange) => Promise<void>) {
    this.subs.push(
      // Every surface opens a change through this ONE command (see openPendingChange).
      vscode.commands.registerCommand("builderforce.openChange", (change: PendingChange) =>
        openWorld(change?.path ? change : undefined),
      ),
      vscode.commands.registerCommand("builderforce.refreshChanges", () => {
        refreshPendingChanges();
        return this.refresh();
      }),
      // "Review changes" from the palette and the chat's pending-changes bar mean the same thing: show me the list.
      vscode.commands.registerCommand("builderforce.reviewChanges", () => openWorld()),
      vscode.commands.registerCommand("builderforce.openSourceControl", () => openSourceControl()),
      // Recount whenever git moves — an edit, a stage, a commit, a checkout — and
      // whenever an agent tool writes to disk (the host fires refreshPendingChanges).
      watchPendingChanges(() => void this.refresh()),
    );
    void this.refresh();
  }

  /** Files changed and not committed, as of the last read. */
  get total(): number {
    return this._total;
  }

  async refresh(): Promise<void> {
    if (this.disposed) return;
    const set = await detectPendingChanges();
    if (this.disposed) return;
    this._total = set.total;
    this.changed.fire();
  }

  dispose(): void {
    this.disposed = true;
    for (const s of this.subs) s.dispose();
    this.subs.length = 0;
  }
}

/** The editor's own Source Control view — where staging, committing and discarding live. */
async function openSourceControl(): Promise<void> {
  await vscode.commands.executeCommand("workbench.view.scm").then(undefined, () => undefined);
  await vscode.commands.executeCommand("workbench.scm.focus").then(undefined, () => undefined);
}
