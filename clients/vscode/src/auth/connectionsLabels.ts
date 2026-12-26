/**
 * Localized copy for the composer Status tab's Connected accounts section (each provider
 * account's health, Test, and the in-chat Reconnect). Translated through `vscode.l10n`
 * and merged into the panel's label bundle; the webview maps `conn.<key>` onto brain-ui's
 * `ConnectionsLabels` (`webview/src/chat/composerLabels.ts`). Its own module so the
 * Status tab's copy does not grow one file.
 *
 * `{code}` is substituted by the component, not by l10n.
 */

import { webviewLabels } from "../shared/webviewLabels";

export const connectionsLabels = webviewLabels({
  "conn.heading": "Connected accounts",
  "conn.empty": "No provider accounts connected.",
  "conn.loadFailed": "Could not load connected accounts.",
  "conn.unavailable": "Connected accounts are not available from here.",
  "conn.authOauth": "Subscription",
  "conn.authApiKey": "API key",
  "conn.healthOk": "Working",
  "conn.healthCapacity": "Usage limit reached — add credits or wait for the reset",
  "conn.healthNotEntitled": "Signed in, but the plan does not cover this model",
  "conn.healthRejected": "Sign-in expired — reconnect",
  "conn.healthUnresolved": "Credential could not be read — reconnect",
  "conn.test": "Test",
  "conn.testing": "Testing…",
  "conn.testOk": "Connection works",
  "conn.reconnect": "Reconnect",
  "conn.pasteHint": "Sign in on the page that opened, then paste the code it shows.",
  "conn.pastePlaceholder": "Paste code",
  "conn.finish": "Finish",
  "conn.finishing": "Finishing…",
  "conn.cancel": "Cancel",
  "conn.deviceHint": "Approve in your browser — the page shows code {code}.",
  "conn.reconnected": "Reconnected",
  "conn.errDenied": "The connection was declined.",
  "conn.errExpired": "That code expired — reconnect again.",
  "conn.errStart": "Could not start reconnecting.",
  "conn.errFailed": "Could not reconnect.",
  "conn.errManagerRequired": "Requires Manager role",
  "conn.errDeveloperRequired": "Requires Developer role",
  "conn.errTestCooldown": "This connection was tested a moment ago. Try again in a few seconds.",
});
