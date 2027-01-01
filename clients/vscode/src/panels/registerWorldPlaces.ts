import * as vscode from "vscode";
import { invalidateProjectEvermind } from "../bfApi";
import { openWorkspace } from "../workspace/openWorkspace";
import { revealChatView } from "./chatView";
import { EvermindPlace } from "./evermindPlace";
import { registerLegacyViewCommands } from "./legacyViewCommands";
import { VisualizationPanel } from "./visualizationPanel";
import { registerWorldLauncher } from "./worldLauncher";
import type { WorldPanelParts } from "./worldPanelPart";
import type { WorldPlace } from "./worldPlaceProtocol";
import { WorldSectionsFeed } from "./worldSections/feed";
import { worldSectionGroups, type WorldSectionSources } from "./worldSections/groups";
import { commandTitles } from "./worldSections/rowActions";

export interface WorldPlacesSources extends WorldSectionSources {
  /** The Procedures page's side of the panel (`experience/skillsPlace.ts`). */
  readonly skills: WorldPanelParts;
}

/** What waits on the person, on the BuilderForce icon: changed files, requests and live meetings. */
function launcherBadge({ changes, approvals, meetings }: WorldSectionSources): vscode.ViewBadge | undefined {
  const waiting = approvals.pendingCount + meetings.liveCount;
  const value = changes.total + waiting;
  if (value === 0) return undefined;
  const lines = [
    ...(changes.total > 0 ? [vscode.l10n.t("{0} uncommitted file(s) waiting for review", changes.total)] : []),
    ...(waiting > 0 ? [vscode.l10n.t("{0} requests need you · {1} meetings live", approvals.pendingCount, meetings.liveCount)] : []),
  ];
  return { value, tooltip: lines.join("\n") };
}

/**
 * The World in place of the former sidebar: the icon that opens it, the lists its tabs draw, the pages its places hold, and
 * the commands that used to focus a sidebar section. Nothing here loads the World; the panel makes its parts when it opens.
 */
export function registerWorldPlaces(ctx: vscode.ExtensionContext, src: WorldPlacesSources): vscode.Disposable {
  const openPlace = (place: WorldPlace): Promise<void> => VisualizationPanel.openPlace(ctx, place);
  // The chat view itself when this editor has one, whatever the tab setting: pressing the icon never makes another tab.
  const openChat = async (): Promise<void> => {
    if (!(await revealChatView())) await openWorkspace(ctx);
  };
  const launcher = registerWorldLauncher({ openWorld: () => VisualizationPanel.open(ctx), openChat, focusChat: () => revealChatView() });
  const repaintBadge = (): void => launcher.setBadge(launcherBadge(src));
  const titleOf = commandTitles(ctx.extension.packageJSON);

  VisualizationPanel.useParts((link) => [
    new WorldSectionsFeed(worldSectionGroups(src), titleOf, link, repaintBadge),
    new EvermindPlace(ctx, link),
    ...src.skills(link),
  ]);

  return vscode.Disposable.from(
    launcher,
    src.changes.onDidChange(repaintBadge),
    registerLegacyViewCommands({ openPlace, openChat }),
    vscode.commands.registerCommand("builderforce.refreshWork", () => {
      void vscode.commands.executeCommand("builderforce.refreshSessions");
      void vscode.commands.executeCommand("builderforce.refreshProjects");
    }),
    vscode.commands.registerCommand("builderforce.refreshHealth", () => {
      void src.insights.refresh();
      void src.diagnostics.refresh();
    }),
    vscode.commands.registerCommand("builderforce.refreshEvermind", async () => {
      // Not from the 60s head cache: that is the very read the person asked to redo.
      invalidateProjectEvermind();
      await openPlace({ kind: "knowledge", section: "evermind" });
      VisualizationPanel.send({ type: "refresh" });
    }),
    vscode.commands.registerCommand("builderforce.refreshVoiceMarketplace", async () => {
      await openPlace({ kind: "marketplace" });
      VisualizationPanel.send({ type: "refresh" });
    }),
  );
}
