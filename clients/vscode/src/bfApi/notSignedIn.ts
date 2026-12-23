import * as vscode from "vscode";

/**
 * THE ONE "not signed in" failure of the extension's BuilderForce clients (`bfApi/*`, the platform tools): an Error whose message
 * is already the person's sentence, in their language. There is no English sentinel for a caller to translate later — every
 * caller shows `message` as it is (`explainError` included).
 */
export function notSignedInError(): Error {
  return new Error(vscode.l10n.t("You're not signed in to BuilderForce."));
}
