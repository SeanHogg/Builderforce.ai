import * as vscode from "vscode";
import type { WorldPlace } from "./worldPlaceProtocol";

export interface LegacyViewPorts {
  openPlace(place: WorldPlace): Promise<void>;
  openChat(): Promise<void>;
}

const place = (to: WorldPlace) => (ports: LegacyViewPorts) => ports.openPlace(to);

/** Where each former sidebar section now lives. Its `focus` command (people have keybindings on them) opens that place. */
const LEGACY_VIEWS: Readonly<Record<string, (ports: LegacyViewPorts) => Promise<unknown> | Thenable<unknown>>> = {
  "builderforce.welcome.focus": place({ kind: "needsYou" }),
  "builderforce.work.focus": place({ kind: "needsYou" }),
  "builderforce.inbox.focus": place({ kind: "needsYou" }),
  "builderforce.localWork.focus": place({ kind: "changes" }),
  "builderforce.changes.focus": place({ kind: "changes" }),
  // Insights belong to a project: the command asks for one when none is selected.
  "builderforce.health.focus": () => vscode.commands.executeCommand("builderforce.openProject360"),
  "builderforce.evermind.focus": place({ kind: "knowledge", section: "evermind" }),
  "builderforce.skills.focus": place({ kind: "knowledge", section: "skills" }),
  "builderforce.voiceMarketplace.focus": place({ kind: "marketplace" }),
  "builderforce.chatViewSidebar.focus": (ports) => ports.openChat(),
};

export function registerLegacyViewCommands(ports: LegacyViewPorts): vscode.Disposable {
  return vscode.Disposable.from(...[
    "builderforce.welcome.focus",
    "builderforce.work.focus",
    "builderforce.inbox.focus",
    "builderforce.localWork.focus",
    "builderforce.changes.focus",
    "builderforce.health.focus",
    "builderforce.evermind.focus",
    "builderforce.skills.focus",
    "builderforce.voiceMarketplace.focus",
    "builderforce.chatViewSidebar.focus",
  ].map((id) => vscode.commands.registerCommand(id, () => LEGACY_VIEWS[id]!(ports))));
}
