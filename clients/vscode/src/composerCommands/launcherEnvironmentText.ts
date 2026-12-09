import * as vscode from "vscode";
import type { LauncherEnvironmentText } from "./launcherEnvironments";

/** The refusals of a panel command, in the editor's language (worded when refused, so a language change applies at once). */
export function launcherEnvironmentText(): LauncherEnvironmentText {
  const t = vscode.l10n.t;
  return {
    gone: (id) => t("The launcher environment \"{0}\" is no longer running.", id),
    noService: (id, serviceId) => t("The launcher environment \"{0}\" has no service \"{1}\".", id, serviceId),
    needsService: (command) => t("\"{0}\" needs a service.", command),
    get notACommand() { return t("Not an environment command."); },
    get untrusted() { return t("Trust this workspace before restarting or starting a launcher service."); },
  };
}
