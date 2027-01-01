import * as vscode from "vscode";
import type { DiagnosticsController } from "../../diagnostics/diagnostics";
import type { InsightsController } from "../../diagnostics/insights";
import type { PendingChangesController } from "../../git/pendingChangesController";
import type { LocalWorkTreeProvider } from "../../localWork/localWorkTreeProvider";
import type { MeetingsTreeProvider } from "../../meetings/meetings";
import type { ProjectsTreeProvider } from "../../project/projectsTree";
import type { SessionsTreeProvider } from "../../sessions/sessionsTree";
import type { ClosedTasksTreeProvider } from "../../tickets/closedTasksTree";
import { InboxQuickActionsProvider, type InboxTreeProvider } from "../../tickets/inboxTree";
import { currentCapabilities } from "../../tools/capabilityContext";
import type { SectionGroup } from "./feed";

/** The providers that hold the lists' state. */
export interface WorldSectionSources {
  readonly sessions: SessionsTreeProvider;
  readonly tasks: ProjectsTreeProvider;
  /** Done, cancelled and archived tickets, kept out of the open Tasks list. */
  readonly closedTasks: ClosedTasksTreeProvider;
  readonly approvals: InboxTreeProvider;
  readonly meetings: MeetingsTreeProvider;
  readonly insights: InsightsController;
  readonly diagnostics: DiagnosticsController;
  readonly localWork: LocalWorkTreeProvider;
  readonly changes: PendingChangesController;
}

/** The requests and live meetings that wait on the person, as of the last read. None signed out. */
export function waitingOnPerson({ approvals, meetings }: Pick<WorldSectionSources, "approvals" | "meetings">): { requests: number; live: number } {
  return currentCapabilities().inbox ? { requests: approvals.pendingCount, live: meetings.liveCount } : { requests: 0, live: 0 };
}

/**
 * Which lists each part of the World shows, and the commands on their headers:
 *   • Needs you: requests, tasks (open, then closed), meetings, quick actions
 *   • Chats: sessions
 *   • Changes: what is uncommitted, and the tickets kept on this machine
 *   • Insights kiosk: spend today, audits
 * Requests, tasks, meetings and sessions are account data, so signed out they are not listed.
 */
export function worldSectionGroups(src: WorldSectionSources): SectionGroup[] {
  const t = vscode.l10n.t;
  const { tasks, sessions, approvals, meetings, insights, diagnostics, changes } = src;
  const inbox = (): boolean => currentCapabilities().inbox;
  const work = (): boolean => currentCapabilities().work;
  return [
    {
      id: "needsYou",
      count: () => {
        const { requests, live } = waitingOnPerson(src);
        return requests + live;
      },
      sections: [
        {
          id: "needs", label: t("Needs you"), provider: approvals, available: inbox,
          actions: [{ command: "builderforce.humanRequests" }, { command: "builderforce.refreshInbox" }],
        },
        {
          id: "tasks", label: t("Tasks"), provider: tasks, available: work,
          actions: [
            { command: "builderforce.openBoard" },
            { command: "builderforce.projectFilterStatus" },
            { command: "builderforce.projectGroupBy" },
            { command: "builderforce.projectSortBy" },
            { command: "builderforce.projectViewHierarchy", when: () => !tasks.arrangement.hierarchy },
            { command: "builderforce.projectViewFlat", when: () => tasks.arrangement.hierarchy },
            { command: "builderforce.projectFilterAttentionOn", when: () => !tasks.arrangement.needsAttention },
            { command: "builderforce.projectFilterAttentionOff", when: () => tasks.arrangement.needsAttention },
            { command: "builderforce.projectFilterMineOn", when: () => !tasks.arrangement.assignedToMe },
            { command: "builderforce.projectFilterMineOff", when: () => tasks.arrangement.assignedToMe },
            { command: "builderforce.refreshWork" },
          ],
        },
        { id: "closedTasks", label: t("Closed"), provider: src.closedTasks, collapsed: true, available: work },
        {
          id: "meetings", label: t("Meetings"), provider: meetings, available: inbox,
          actions: [{ command: "builderforce.scheduleMeeting" }],
          empty: { label: t("No upcoming meetings"), command: "builderforce.scheduleMeeting" },
        },
        { id: "quick", label: t("Quick actions"), provider: new InboxQuickActionsProvider(), collapsed: true, available: inbox },
      ],
    },
    {
      id: "chats",
      sections: [{
        id: "sessions", label: t("Sessions"), provider: sessions, available: work,
        actions: [{ command: "builderforce.newSession" }, { command: "builderforce.toggleShowArchived" }, { command: "builderforce.refreshWork" }],
      }],
    },
    {
      id: "changes",
      sections: [
        {
          id: "pending", label: t("Uncommitted changes"), changed: changes.onDidChange,
          describe: () => (changes.total > 0 ? t("{0} pending", changes.total) : t("No uncommitted changes")),
          actions: [
            { command: "builderforce.openPullRequest", when: () => changes.total > 0 },
            { command: "builderforce.openSourceControl" },
            { command: "builderforce.refreshChanges" },
          ],
        },
        {
          id: "localWork", label: t("Local work"), provider: src.localWork,
          actions: [{ command: "builderforce.localWork.createTicket" }, { command: "builderforce.localWork.refresh" }],
          empty: { label: t("No tickets on this machine yet"), command: "builderforce.localWork.createTicket" },
        },
      ],
    },
    {
      id: "health",
      // The live insights stream runs only while the kiosk is open.
      onWatched: (watched) => insights.setViewVisible(watched),
      sections: [
        {
          id: "spend", label: t("Spend today"), provider: insights.treeProvider, describe: () => insights.summary(),
          actions: [{ command: "builderforce.refreshHealth" }], empty: { label: t("Waiting for usage data…") },
        },
        {
          id: "audits", label: t("Audits"), provider: diagnostics.treeProvider, describe: () => diagnostics.summary(),
          empty: { label: t("No audits available") },
        },
      ],
    },
  ];
}
