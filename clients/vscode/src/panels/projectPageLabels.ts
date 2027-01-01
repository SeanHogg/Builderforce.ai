import { webviewLabels } from "../shared/webviewLabels";

const projectPageTitles = {
  "backlog.title": "Backlog",
  "prd.title": "PRDs & Specs",
  "roadmap.title": "Roadmap",
  "retros.title": "Retrospectives",
  "poker.title": "Planning Poker",
};

export const worldPlaceLabels = webviewLabels({
  ...projectPageTitles,
  "world.workspacePicker": "Switch or create a workspace",
  "world.projectPicker": "Select or create a project…",
  "world.board": "Open board",
  "world.health": "Project 360",
  "world.gate": "City gate",
  "world.office": "Site office",
  "world.sources": "Sources kiosk",
  "world.depot": "Server depot",
  "world.showClosed": "Show closed",
  "world.hideClosed": "Hide closed",
  "world.runTask": "Run",
  "world.closedHidden": "({0} closed hidden)",
  "world.openDiff": "Open the diff",
  "world.openChat": "Open Chat",
  "world.startSession": "Start Session",
  "world.openSession": "Open Creation Session",
  "world.status": "Status",
  "world.knowledge": "Knowledge",
  "world.models": "BuilderForce Models",
  "world.procedures": "Procedures",
  "world.marketplace": "Marketplace",
  "world.refresh": "Refresh",
  "world.untitledChat": "Untitled chat",
  "world.noProject": "Choose a project to see its health here.",
  "world.loading": "Loading…",
  "world.rowActions": "Actions for {name}",
  "world.toggleRow": "Show or hide {name}",
  "world.openOnCanvas": "Open on its canvas",
  "world.placesFailed": "This session's objects could not be read again. What you see may be out of date.",
  "world.retry": "Try again",
  "world.roomEditRefused": "The office was changed somewhere else, so your change was not saved. Apply it to the office you see now, or discard it.",
  "world.roomEditApply": "Apply my change",
  "world.roomEditDiscard": "Discard",
});

/**
 * Localized UI strings for the bundled <ProjectListView> + the per-view mappers.
 * The webview ships no i18n stack (next-intl is web-only), so the host translates
 * via `vscode.l10n` and forwards a `list.*` / `page.*` / `st.*` / `pr.*` bundle
 * through `init` — the SAME pattern the Brain chat + Project 360 use for labels.
 */
export const buildProjectPageLabels = webviewLabels({
  ...projectPageTitles,
  // Generic <ProjectListView>
  "list.refresh": "Refresh",
  "list.connecting": "Loading…",
  "list.loadError": "Couldn't load this page",
  "list.items": "items",
  // Per-view titles + empty hints
  "backlog.empty": "No tasks yet",
  "backlog.emptyHint": "Create tasks in this project to see them here.",
  "prd.empty": "No specs yet",
  "prd.emptyHint": "Draft a PRD or spec for this project to see it here.",
  // Task statuses (Backlog groups)
  "st.in_progress": "In progress",
  "st.in_review": "In review",
  "st.todo": "To do",
  "st.blocked": "Blocked",
  "st.done": "Done",
  "st.backlog": "Backlog",
  // Spec statuses (PRD groups)
  "st.draft": "Draft",
  "st.ready": "Ready",
  "st.complete": "Complete",
  "st.other": "Other",
  // Task priorities (badges)
  "pr.urgent": "Urgent",
  "pr.high": "High",
  "pr.medium": "Medium",
  "pr.low": "Low",
  // Row actions
  "act.openTask": "Open a working session for this task",
  "act.workPrd": "Work on this spec with the Brain",
  "prd.seed": "Let's work on the spec \"{title}\". Summarise it, then help me move it forward.",
  // Roadmap
  "roadmap.empty": "No roadmap items yet",
  "roadmap.emptyHint": "Add roadmap items to this project to see them here.",
  "hz.now": "Now",
  "hz.next": "Next",
  "hz.later": "Later",
  "roadmap.seed": "Let's work on the roadmap item \"{title}\". Summarise it and help me plan the work to deliver it.",
  "act.workRoadmap": "Plan this roadmap item with the Brain",
  // Retrospectives + Planning Poker (workspace-scoped)
  "retros.empty": "No retrospectives yet",
  "retros.emptyHint": "Start a retrospective in your workspace to see it here.",
  "retros.seed": "Open the retrospective \"{title}\": summarise the feedback and turn the action items into tasks.",
  "act.workRetro": "Review this retrospective with the Brain",
  "poker.empty": "No planning-poker sessions yet",
  "poker.emptyHint": "Start a planning-poker session in your workspace to see it here.",
  "poker.seed": "Summarise the planning-poker session \"{title}\" and its story estimates, and flag anything unestimated.",
  "act.workPoker": "Review this session with the Brain",
  // Session statuses (retros/poker groups)
  "st.active": "Active",
  "st.closed": "Closed",
});
