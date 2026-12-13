/**
 * The `agents` launcher plugin's settings, built in the extension host: every word of the Agent World in the person's
 * VS Code language (`vscode.l10n.t`), and the plugin's own messages. Typed as agent-world's full `WorldLabels`, so a
 * label the world adds fails to compile here until it is localized. `{name}` placeholders are passed as themselves
 * (`template`), so the page still fills them.
 */
import * as vscode from "vscode";
import type { PluralLabel, WorldLabels } from "@builderforce/agent-world";
import { template } from "../launcherLabels";
import type { AgentsPluginConfig } from "./plugin";

/**
 * A label with plural forms: one l10n entry per form (translators give each language the forms it has), each with
 * `{count}` left for the page to fill. The page picks the form with `Intl.PluralRules`, in its own locale.
 */
function plural(one: string, other: string): PluralLabel {
  return { one: template(one, "count"), other: template(other, "count") };
}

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
    budgetReachedEstimated: t("The daily budget is spent (estimated: a model had no known price): no new work starts today."),
    budgetReachedMonth: t("The monthly budget is spent: no new work starts this month."),
    budgetReachedMonthEstimated: t("The monthly budget is spent (estimated: a model had no known price): no new work starts this month."),
    spentEstimated: t("estimated"),
    spentEstimatedLine: template("≈ {spent} ({estimated})", "spent", "estimated"),
    fixtureNotice: t("Fixture data: the sources in this launch are test fixtures, not live feeds."),
    stopped: t("Stopped"),
    briefIntro: t("Your manager uses this brief to assign work. You can follow each handoff in the shared office."),
    briefTitle: t("Brief your growth manager"),
    purpose: t("What should the team accomplish?"),
    example: t("For example, find a market opportunity in the sample sources and draft a post for our sales team."),
    responsibilities: t("Set team responsibilities"),
    managerDuty: t("Decide which opportunities to pursue and delegate the work."),
    researchDuty: t("Check the sources and document evidence for promising leads."),
    contentDuty: t("Turn a supported opportunity into a draft post."),
    salesDuty: t("Qualify potential customers and prepare follow-up."),
    knowledgeDuty: t("Link findings and decisions to their sources."),
    reviewBrief: t("Review permissions and budget"),
    sendBrief: t("Send brief to manager"),
    briefSent: t("Brief sent. Follow the handoffs in team activity."),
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
    sourceItems: plural("{count} item", "{count} items"),
    sourceReads: plural("{count} read", "{count} reads"),
    fixture: t("fixture"),
    knowledgeCount: plural("{count} knowledge record", "{count} knowledge records"),
    actionsCount: plural("{count} simulated action", "{count} simulated actions"),
    approvalsWaiting: plural("{count} approval waiting for you", "{count} approvals waiting for you"),
    announceState: template("{agent}: {state}", "agent", "state"),
    keyboardHint: t("Keyboard: Tab moves between agents and buttons, the arrow keys move between agents in the office, Enter or Space opens an agent, Escape closes it."),
    grants: {
      heading: t("Review what this workforce asks for"),
      intro: t("Nothing runs until you accept. Every external action is simulated: it is recorded and nothing is sent outside."),
      pending: t("Waiting for you to accept: no agent works until then."),
      declined: t("Declined: nothing was started."),
      accepted: t("Accepted: the workforce is active."),
      failed: t("Accepted, but the workforce could not start: nothing is running."),
      accept: t("Accept and activate"),
      decline: t("Decline"),
      agentsHeading: plural("{count} agent", "{count} agents"),
      tools: t("Tools"),
      noTools: t("none"),
      budget: t("Budget"),
      noBudget: t("no limit"),
      budgetTokens: plural("{count} token", "{count} tokens"),
      budgetSteps: plural("{count} step", "{count} steps"),
      autonomyHeading: t("Autonomy:"),
      externalHeading: t("External actions (simulated)"),
      externalSimulated: t("simulated"),
      externalNone: t("No external actions."),
      effectBlocked: t("blocked"),
      effectApproval: t("needs your approval"),
      effectAllowed: t("allowed"),
      alwaysApprove: template("Always asks you first: {tools}", "tools"),
      sourcesHeading: t("Sources"),
      sourcesNone: t("No sources."),
      sourceOff: t("off"),
      sourceLive: t("live network read"),
      ceilingHeading: t("Total budget ceiling"),
      ceilingDay: template("{amount} per day", "amount"),
      ceilingMonth: template("{amount} per month", "amount"),
      ceilingAgents: template("The agents' own limits add up to {amount}", "amount"),
      ceilingTokens: plural("The agents' own limits add up to {count} token", "The agents' own limits add up to {count} tokens"),
      ceilingNone: t("No ceiling is set."),
    },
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
      budgetReachedMonth: t("The monthly budget was reached"),
      recovered: plural("Recovered from a checkpoint; {count} task resumed", "Recovered from a checkpoint; {count} tasks resumed"),
    },
  };
}

/** `projectId`: the Builderforce project the workspace is LINKED to; it qualifies the agents' platform memory. Unlinked: absent, the agents' memory stays on this device. */
export function agentsPluginConfig(projectId?: string): AgentsPluginConfig {
  const t = vscode.l10n.t;
  return {
    ...(projectId ? { projectId } : {}),
    tab: t("Agents"),
    failed: template("The agents could not start: {message}", "message"),
    budgetFailed: template("{message}: the edited budget could not be applied", "message"),
    noModel: t("This launch has no AI resource, so its agents cannot reach a model. Add an `ai` resource to the manifest."),
    labels: agentWorldLabels(),
    locale: vscode.env.language,
  };
}
