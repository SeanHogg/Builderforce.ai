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
  "app.signedOutBanner": "No model is ready on this computer yet. Download one, or connect a plan or API key you have. Neither needs a BuilderForce account.",
  "app.accountModels": "BuilderForce Free and Paid models need an account.",
  "app.accountPage": "This page shows your BuilderForce account. Chatting with your own models and training new ones works without an account.",
  "app.trainModel": "Train a model",
  "app.connectProvider": "Connect a provider",
  "app.useLocalModel": "Use a local model",
  "app.connecting": "Connecting…",
  "app.connectFailed": "Couldn't reach BuilderForce. Check your connection and try again.",
  "app.otherWorkspace": "BuilderForce is signed in to another workspace than the one selected here. Try again, or select the workspace again.",
  "app.draftElsewhere": "This draft belongs to another workspace, so it cannot be saved in this one. Switch back to that workspace, or start a new draft here.",
  "app.newDraft": "New draft",
  "app.retry": "Retry",
  "app.signInAgain": "Sign in again",
  "app.noFolder": "No folder is open. Open one so the agent can work on your files.",
  "app.openFolder": "Open folder",
});
