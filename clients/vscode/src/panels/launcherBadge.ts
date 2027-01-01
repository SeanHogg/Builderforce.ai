import * as vscode from "vscode";
import { reportExtensionError } from "../diagnostics/errorReporter";
import { allowsBackgroundPlatformRequests } from "../platform/platformPolicy";
import { createRefreshCoalescer } from "../shared/refreshCoalescer";
import { waitingOnPerson, type WorldSectionSources } from "./worldSections/groups";

type BadgeSources = Pick<WorldSectionSources, "changes" | "approvals" | "meetings">;

/** Recounts asked for together are one. */
export const BADGE_RECOUNT_MS = 2_000;

/** What waits on the person, on the BuilderForce icon: changed files, requests and live meetings. */
function badgeOf(src: BadgeSources): vscode.ViewBadge | undefined {
  const { requests, live } = waitingOnPerson(src);
  const { total } = src.changes;
  const value = total + requests + live;
  if (value === 0) return undefined;
  const lines = [
    ...(total > 0 ? [vscode.l10n.t("{0} uncommitted file(s) waiting for review", total)] : []),
    ...(requests + live > 0 ? [vscode.l10n.t("{0} requests need you · {1} meetings live", requests, live)] : []),
  ];
  return { value, tooltip: lines.join("\n") };
}

export interface LauncherBadge extends vscode.Disposable {
  /** Draws the counts as last read. */
  repaint(): void;
}

/**
 * Keeps the icon's count current with the World closed. It has no timer of its own: the lists say they changed when the
 * attention poller sees a change (a meeting going live is one), the project switches, or the person signs in or out, and then
 * both are counted again.
 */
export function createLauncherBadge(src: BadgeSources, setBadge: (badge: vscode.ViewBadge | undefined) => void): LauncherBadge {
  const repaint = (): void => setBadge(badgeOf(src));
  const recount = createRefreshCoalescer(async () => {
    if (allowsBackgroundPlatformRequests()) {
      await Promise.all([src.approvals, src.meetings].map(async (list) => {
        try {
          await list.getChildren();
        } catch (error) {
          void reportExtensionError(error, { operation: "world:badge" });
        }
      }));
    }
    repaint();
  }, BADGE_RECOUNT_MS);
  // Painted at once as well: signing out must not leave the old count up while the recount waits its turn.
  const changed = (): void => { repaint(); recount.request(); };
  const subs = vscode.Disposable.from(
    src.changes.onDidChange(repaint),
    src.approvals.onDidChangeTreeData(changed),
    src.meetings.onDidChangeTreeData(changed),
    recount,
  );
  recount.request();
  return { repaint, dispose: () => subs.dispose() };
}
