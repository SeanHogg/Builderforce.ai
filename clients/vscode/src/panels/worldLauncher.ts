import * as vscode from "vscode";
import { surfaceError } from "../diagnostics/errorReporter";

/** The one view behind the BuilderForce icon. */
export const LAUNCHER_VIEW = "builderforce.launcher";
const OPEN_WORLD_AND_CHAT = "builderforce.openWorldAndChat";

/** A view reported visible this soon after it registers was restored with the window: nobody pressed the icon. */
export const RESTORED_VIEW_MS = 1500;

export interface WorldLauncherPorts {
  openWorld(): Promise<void>;
  /** Opens the chat and puts the cursor in it. */
  openChat(): Promise<void>;
  /** Puts the cursor back in the chat that is already open. */
  focusChat(): Promise<unknown>;
  /** Leaves the sidebar closed, and on another view, so opening it again does not land here. */
  leaveSidebar(): Promise<void>;
  report(error: unknown): void;
  now(): number;
}

/**
 * The BuilderForce icon opens the World and the chat. An editor icon can only reveal a view, so the view it reveals does the
 * opening and steps aside. It stays, with its button, when it was merely restored with the window or when opening failed.
 */
export class WorldLauncher {
  private readonly since: number;
  private opening: Promise<boolean> | undefined;

  constructor(private readonly ports: WorldLauncherPorts) {
    this.since = ports.now();
  }

  /** The launcher view was shown or hidden. */
  onVisibility(visible: boolean): Promise<boolean> {
    if (!visible || this.ports.now() - this.since < RESTORED_VIEW_MS) return Promise.resolve(false);
    return this.launch();
  }

  /** The button, the command and the icon: one launch at a time. True when both opened. */
  launch(): Promise<boolean> {
    this.opening ??= this.open().finally(() => { this.opening = undefined; });
    return this.opening;
  }

  private async open(): Promise<boolean> {
    const { ports } = this;
    try {
      await ports.openWorld();
      await ports.openChat();
      await ports.leaveSidebar();
      // Leaving the sidebar moved the focus to the editor.
      await ports.focusChat();
      return true;
    } catch (error) {
      ports.report(error);
      return false;
    }
  }
}

/** Shows Explorer before closing: the sidebar reopens on the view it closed on, and that must not be the launcher. */
async function leaveSidebar(): Promise<void> {
  await vscode.commands.executeCommand("workbench.view.explorer");
  await vscode.commands.executeCommand("workbench.action.closeSidebar");
}

export interface LauncherView extends vscode.Disposable {
  /** The count on the icon. */
  setBadge(badge: vscode.ViewBadge | undefined): void;
}

/** Registers the launcher view and its command. The view has no rows: the manifest's welcome content is its button. */
export function registerWorldLauncher(open: Pick<WorldLauncherPorts, "openWorld" | "openChat" | "focusChat">): LauncherView {
  const launcher = new WorldLauncher({
    ...open,
    leaveSidebar,
    report: (error) => surfaceError(error, "command:openWorldAndChat", vscode.l10n.t("The World and the chat could not open. Use the button in the BuilderForce view to try again.")),
    now: Date.now,
  });
  const view = vscode.window.createTreeView(LAUNCHER_VIEW, {
    treeDataProvider: { getChildren: () => [], getTreeItem: () => new vscode.TreeItem("") } satisfies vscode.TreeDataProvider<never>,
  });
  const subs = vscode.Disposable.from(
    view,
    view.onDidChangeVisibility(({ visible }) => void launcher.onVisibility(visible)),
    vscode.commands.registerCommand(OPEN_WORLD_AND_CHAT, () => launcher.launch()),
  );
  return { setBadge: (badge) => { view.badge = badge; }, dispose: () => subs.dispose() };
}
