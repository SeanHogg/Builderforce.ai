import * as vscode from "vscode";
import { invalidateProjectEvermind } from "../bfApi";
import { ConnectionsPlace, type ConnectionsPorts } from "../auth/connectionsPlace";
import { registerConnectionCommands } from "../auth/localConnectionCommands";
import { openWorkspace } from "../workspace/openWorkspace";
import { revealChatView } from "./chatView";
import { EvermindPlace } from "./evermindPlace";
import { createLauncherBadge } from "./launcherBadge";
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
  /** The Connections page's side of the panel. */
  readonly connections: ConnectionsPorts;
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
  const badge = createLauncherBadge(src, launcher.setBadge);
  const titleOf = commandTitles(ctx.extension.packageJSON);

  VisualizationPanel.useParts((link) => [
    new WorldSectionsFeed(worldSectionGroups(src), titleOf, link, badge.repaint),
    new EvermindPlace(ctx, link),
    new ConnectionsPlace(src.connections, link),
    ...src.skills(link),
  ]);

  return vscode.Disposable.from(
    launcher,
    badge,
    registerConnectionCommands(() => openPlace({ kind: "connections" })),
    registerLegacyViewCommands({ openPlace, openChat, openInsights: () => VisualizationPanel.openInsights(ctx) }),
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
