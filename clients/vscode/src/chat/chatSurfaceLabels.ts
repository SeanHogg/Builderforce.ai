/**
 * Localized copy for the chat surface's shared chrome — the header's History lever, the
 * chat-history rows (brain-ui `ChatHistoryList` / `ChatHistoryRow`, which replaced the
 * native chat `<select>`) and the empty state's greeting and starters (brain-ui
 * `SurfaceEmptyState`). Merged into the panel's label bundle like `authLabels` and
 * `chatTicketsLabels`; its own module so the panel does not grow for it.
 *
 * The starter tiles reuse the composer's `app.suggest*` keys (one fixed list, two places
 * it shows), so only the empty state's own lines are declared here. `{title}` is filled
 * by the renderer, not by l10n.
 */

import { webviewLabels } from "../shared/webviewLabels";

export const chatSurfaceLabels = webviewLabels({
  "app.historyShow": "Chat history",
  "app.historyHide": "Back to the chat",
  "app.historyLoading": "Loading…",
  "app.historyEmpty": "No chats yet",
  "app.chatActions": "Chat actions",
  "app.chatActionsAria": "Actions for {title}",
  "app.chatRunning": "Running",
  "app.chatAwaiting": "Needs an answer",
  "app.chatSummarize": "Summarize",
  "app.chatDelete": "Delete",
  "app.chatArchive": "Archive",
  "app.chatStatsAgents": "{count} agents",
  // The history row's linked-ticket column (brain-ui `ChatTicketStats`). The
  // `{pct}`/`{open}`/`{done}`/`{count}`/`{id}` tokens are filled by the row, not by l10n.
  "app.chatTicketStats": "{pct}% · {open} open · {done} done",
  "app.chatTicketStatsAria": "{pct}% complete: {open} open and {done} done tickets",
  "app.chatTicketStatsCount": "{pct}% · {count} tickets",
  "app.chatTicketStatsCountAria": "{pct}% complete across {count} tickets",
  "app.chatTicketStatsCountOnly": "{count} tickets",
  "app.chatTicketStatsCountOne": "{count} ticket",
  "app.chatUntitled": "Chat {id}",
  "app.chatDaysIdle": "{days}D",
  "app.chatTicketStatsNone": "No tickets",
  "app.emptyTitle": "What are we working on?",
  "app.emptyHint": "Ask about this workspace, or start from one of these.",
  "app.startersHeading": "Start with",
});
