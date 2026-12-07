/**
 * The `agents` launcher plugin's settings, built in the extension host: every word of the Agent World in the person's
 * VS Code language (`vscode.l10n.t`), and the plugin's own messages. Typed as agent-world's full `WorldLabels`, so a
 * label the world adds fails to compile here until it is localized. `{name}` placeholders are passed as themselves
 * (`template`), so the page still fills them.
 */
import * as vscode from "vscode";
import type { WorldLabels } from "@builderforce/agent-world";
import { template } from "../launcherLabels";
import type { AgentsPluginConfig } from "./plugin";

export function agentWorldLabels(): WorldLabels {
  const t = vscode.l10n.t;
  return {
    title: t("Agent World"),
    region: t("Agent World: the workforce's agents, approvals and activity"),
    states: { idle: t("Idle"), thinking: t("Thinking"), executing: t("Working"), waiting: t("Waiting"), failed: t("Failed"), recovering: t("Recovering") },
    autonomy: { advisory: t("Advisory"), supervised: t("Supervised"), autonomous: t("Autonomous") },
    statusLine: template("{working} working · {idle} idle · {waiting} waiting · {failed} failed", "working", "idle", "waiting", "failed"),
    spent: template("Spent {spent}", "spent"),
    spentOfCap: template("Spent {spent} of {cap} today", "spent", "cap"),
    budgetReached: t("The daily budget is spent: no new work starts today."),
    fixtureNotice: t("Fixture data: the sources in this launch are test fixtures, not live feeds."),
    stopped: t("Stopped"),
    start: t("Start the workforce"),
    office: t("The office"),
    headquarters: t("Headquarters"),
    lead: t("Lead"),
    executive: t("Executive"),
    approvalsHeading: t("Waiting for you"),
    approvalsEmpty: t("Nothing is waiting for your approval."),
    approve: t("Approve"),
    decline: t("Decline"),
    approvalAsk: template("{agent} asks to run {tool}", "agent", "tool"),
    activityHeading: t("Activity"),
    activityEmpty: t("No activity yet."),
    agentsHeading: t("Agents"),
    sourcesHeading: t("Sources"),
    sourcesEmpty: t("No source read yet."),
    sourceItems: template("{items} items · {reads} reads", "items", "reads"),
    fixture: t("fixture"),
    knowledgeCount: template("{count} knowledge records", "count"),
    actionsCount: template("{count} simulated actions", "count"),
    columns: { agent: t("Agent"), role: t("Role"), department: t("Department"), state: t("State"), task: t("Task"), runs: t("Runs"), tokens: t("Tokens") },
    inspectorClose: t("Close"),
    inspectorRole: t("Role"),
    inspectorDepartment: t("Department"),
    inspectorTask: t("Working on"),
    inspectorTool: t("Last tool"),
    inspectorOutput: t("Last answer"),
    inspectorRuns: t("Runs"),
    inspectorTokens: t("Tokens"),
    inspectorActions: t("Simulated actions"),
    inspectorNone: t("—"),
    assignPlaceholder: template("Give {agent} a task…", "agent"),
    assign: t("Assign"),
    feed: {
      started: template("{name} started", "name"),
      stoppedLine: template("The workforce stopped: {reason}", "reason"),
      assigned: template("{agent} took on: {task}", "agent", "task"),
      finished: template("{agent} finished", "agent"),
      failed: template("{agent} failed: {error}", "agent", "error"),
      cancelled: template("{agent} was stopped", "agent"),
      message: template("{from} → {to}: {event}", "from", "to", "event"),
      approvalRequested: template("{agent} asks to run {tool}", "agent", "tool"),
      approved: t("Approved"),
      declined: t("Declined"),
      timedOut: t("Approval timed out"),
      action: template("{agent} (simulated): {summary}", "agent", "summary"),
      actionDuplicate: template("{agent} repeated an action already recorded: {summary}", "agent", "summary"),
      sourceRead: template("{source}: {fresh} new items", "source", "fresh"),
      sourceFailed: template("{source} could not be read: {reason}", "source", "reason"),
      knowledge: template("{agent} recorded: {title}", "agent", "title"),
      budgetReached: t("The daily budget was reached"),
      recovered: template("Recovered from a checkpoint; {count} tasks resumed", "count"),
    },
  };
}

export function agentsPluginConfig(): AgentsPluginConfig {
  const t = vscode.l10n.t;
  return {
    tab: t("Agents"),
    failed: template("The agents could not start: {message}", "message"),
    noModel: t("This launch has no AI resource, so its agents cannot reach a model. Add an `ai` resource to the manifest."),
    labels: agentWorldLabels(),
  };
}
