import { webviewLabels } from "../shared/webviewLabels";

/**
 * Localized UI strings for the bundled <Project360View>. The webview ships no i18n
 * stack (next-intl is web-only), so the host translates via `vscode.l10n` (editor
 * display language) and forwards a `p360.*` bundle through `init` — the SAME pattern
 * the Brain chat uses for its labels.
 */
export const buildProject360Labels = webviewLabels({
  "p360.title": "Project 360",
  "p360.subtitle": "The whole picture — health, gaps, and who is moving the work.",
  "p360.overall": "Overall health",
  "p360.progress": "Progress",
  "p360.refresh": "Refresh",
  "p360.openBoard": "Open board",
  "p360.improveAll": "Improve with Brain",
  "p360.connecting": "Loading Project 360…",
  "p360.loadError": "Couldn't load Project 360",
  "p360.noData": "No tasks yet",
  "p360.noDataHint": "Add tasks to this project to see its health, gaps, and team activity.",
  "p360.missingItems": "Missing items — improve health",
  "p360.noGaps": "No gaps found. This project is in good shape.",
  "p360.workforce": "Who's working / idle",
  "p360.noWorkforce": "Nobody is assigned to this project yet.",
  "p360.allDimensions": "All dimensions",
  "p360.counts_open": "open",
  "p360.counts_blocked": "blocked",
  "p360.counts_overdue": "overdue",
  "p360.counts_running": "running",
  "p360.status_working": "Working",
  "p360.status_awaiting": "Awaiting input",
  "p360.status_blocked": "Blocked",
  "p360.status_idle": "Idle",
  "p360.status_available": "Available",
  "p360.member_run": "Run",
  "p360.member_open": "Open",
  "p360.improveSeedIntro": "Here is my project's Project 360 health check. Help me work through these gaps, highest impact first.",
});
