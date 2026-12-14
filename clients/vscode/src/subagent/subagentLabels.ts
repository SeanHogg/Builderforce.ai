/**
 * Localized copy for live sub-agents in the Brain panel — the strip above the composer,
 * the owner / sub-agent tags in the transcript, and steering a queued message into the
 * running turn. Translated through `vscode.l10n` like every panel string and merged into
 * the panel's label bundle; its own module so the panel does not grow for it.
 */

import { webviewLabels } from "../shared/webviewLabels";

export const subagentLabels = webviewLabels({
  // <BrainTimeline>: whose a sub-agent's reply is, and that the chat's agent owns them.
  // `{owner}` is substituted by the renderer, not by l10n.
  "tl.subagentOf": "sub-agent of {owner}",
  "tl.ownerTag": "owner",
  // <SubagentStrip>
  "sub.region": "Sub-agents working in this chat",
  "sub.title": "Sub-agents ({count})",
  "sub.stopAll": "Stop all",
  "sub.collapse": "Hide sub-agents",
  "sub.expand": "Show sub-agents",
  "sub.asks": "{name} wants to run",
  "sub.redirect": "Redirect",
  "sub.stop": "Stop",
  "sub.redirectPlaceholder": "Tell {name} what to do differently…",
  "sub.redirectAria": "Direction for {name}",
  "sub.send": "Send",
  // A queued message pushed into the running turn instead of waiting for it to finish.
  "app.steerNow": "Steer now",
  "app.steerNowHint": "Send it into the running turn now instead of after it",
});
