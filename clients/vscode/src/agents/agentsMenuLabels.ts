/**
 * The `/` menu's AGENTS tab copy for the webview's label bundle, under the `app.<field>` keys `promptMenuLabels` reads
 * (`webview/src/chat/chatLabels.ts` -> brain-ui `promptOptionsLabelsFrom`). Typed as brain-ui's `AgentsLabels`, so a field the
 * tab gains is a compile error here, not a silently English row. The three local-agent rows (Manage, Re-detect, Not
 * installed) keep the picker group's existing `app.localAgents*` keys, so they are not repeated.
 */
import * as vscode from "vscode";
import type { AgentsLabels } from "@seanhogg/builderforce-brain-ui";

type OwnFields = Exclude<keyof AgentsLabels, "agentsManage" | "agentsRefresh" | "agentsUnavailable">;

export function agentsMenuWebviewLabels(): Record<string, string> {
  const t = vscode.l10n.t;
  const copy: Record<OwnFields, string> = {
    agentsTab: t("Agents"),
    agentsFlow: t("Flow"),
    agentsSwitchAria: t("How agents work together"),
    agentsAutoFlow: t("Auto Flow"),
    agentsManual: t("Manual"),
    agentsAutoHint: t("BuilderForce coordinates and picks who makes the changes and who reviews them."),
    agentsManualHint: t("You pick who makes the changes and who reviews them."),
    agentsCoordinator: t("Coordinator"),
    agentsOrAgent: t("Or an installed agent coordinates"),
    agentsBuilderForce: t("BuilderForce"),
    // `{name}` is filled in by brain-ui, not by l10n.
    agentsUsesOwnModel: t("Uses {name}'s own model"),
    agentsRolesAuto: t("Roles · picked by the coordinator"),
    agentsRolesManual: t("Roles"),
    agentsExecutes: t("Executes"),
    agentsReviews: t("Reviews"),
    agentsReviewClone: t("Independent BuilderForce review"),    agentsRolesChatNote: t("Chat answers only, so nobody executes or reviews. Picking an installed agent here sends the chat to that agent."),
    agentsOwnSubscription: t("its own subscription"),
    agentsNoModel: t("no model"),
    agentsExecutesChanges: t("Executes changes"),
    agentsReviewsChanges: t("Reviews changes"),
    agentsRoleModel: t("Model for {role}"),
    agentsPoolDefault: t("Routed pool"),
    agentsInstalled: t("Installed agents · may take part"),
    agentsMayTakePart: t("{name} may take part"),
    agentsReady: t("Ready"),
    agentsNoAgents: t("No installed agents found"),
    agentsNotSignedIn: t("Not signed in. Builderforce Free and PRO need an account."),
    agentsSignIn: t("Sign in"),
    agentsNeedsAccount: t("Needs an account"),
    agentsGroupBuilderforce: t("Builderforce"),
    agentsGroupDevice: t("This device"),
    agentsGroupLogins: t("Your own logins"),
    agentsGroupAccounts: t("Connected accounts"),
    agentsGroupWorkspace: t("Workspace models"),
    agentsPinPool: t("Pin a pool model"),
    agentsProBadge: t("PRO"),
    agentsFreeHint: t("Builderforce Free picks a pool model each turn and fails over inside the pool. You cannot pin a pool model. Connecting a provider account lets you pin its models."),
    addApiKey: t("Add an API key"),
    useKimiLogin: t("Use Kimi Code login"),
    useLocalModel: t("Use a local model"),
    useInstalledAgent: t("Use an installed agent"),
    agentsSignedOutHint: t("Signed out, BuilderForce runs on your own logins and models on this device."),
    agentsChipAuto: t("Auto Flow · {model}"),
    agentsChipAutoNone: t("Auto Flow"),
    agentsChipManual: t("Manual · {executor} → {reviewer}"),
    agentsChipManualSolo: t("Manual · {executor}"),
  };
  return Object.fromEntries((Object.keys(copy) as OwnFields[]).map((field) => [`app.${field}`, copy[field]]));
}
