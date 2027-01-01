import { webviewLabels } from "../shared/webviewLabels";

/**
 * The account-state strings EVERY bundled-React surface renders before its own screen
 * mounts: `WorkspaceApp`'s sign-in wall, the post-login "Connecting…" wait, the
 * "couldn't reach BuilderForce" retry, and the signed-out and no-folder notices.
 *
 * They were declared twice (the Brain panel's bundle and the canvas bundle) and were
 * missing from Evermind, Project 360 and the project pages — which therefore showed
 * the wall in English whatever the editor's language. One builder, spread into every
 * surface's `init.labels`.
 */
export const authLabels = webviewLabels({
  "app.signInPrompt": "Sign in to BuilderForce to start.",
  "app.signIn": "Sign in",
  "app.signedOutBanner": "You're not signed in. You can still chat with a local model or your own provider keys.",
  "app.connectProvider": "Connect a provider",
  "app.useLocalModel": "Use a local model",
  "app.connecting": "Connecting…",
  "app.connectFailed": "Couldn't reach BuilderForce. Check your connection and try again.",
  "app.retry": "Retry",
  "app.signInAgain": "Sign in again",
  "app.noFolder": "No folder is open. Open one so the agent can work on your files.",
  "app.openFolder": "Open folder",
});
