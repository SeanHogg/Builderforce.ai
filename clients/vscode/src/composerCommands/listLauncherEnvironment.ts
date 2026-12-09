/**
 * Lists a started launcher's environment in the Environments panel's registry for as long as the launcher runs.
 * No vscode import.
 */
import type { LauncherEnvironments } from "./launcherEnvironments";
import type { RunningLauncher } from "./folderLaunchers";

/** What names a launcher run: the folder it serves, or the page (`LaunchRequest.page`) shown in it. */
export interface LaunchedFor {
  projectDir: string;
  page?: string;
}

/**
 * The id of a launcher run in the registry. Prefixed so it is never a bare number or a `local:` workspace id — the
 * panel's capture sections read those as a workspace and would attach a browser build's failures to a launcher.
 */
export function launcherEnvironmentId(request: LaunchedFor): string {
  return `launch:${request.page ? `${request.projectDir}\u0000${request.page}` : request.projectDir}`;
}

/**
 * `launcher`, listed. Its `close` first takes it off the list, then closes it — whoever closes it (`/launch stop`, a
 * replacement environment, deactivate). A launcher with no environment control is returned as it is.
 */
export function listLauncherEnvironment(registry: LauncherEnvironments, request: LaunchedFor, launcher: RunningLauncher): RunningLauncher {
  const control = launcher.environment;
  if (!control) return launcher;
  const unlist = registry.register(launcherEnvironmentId(request), control);
  return {
    url: launcher.url,
    ...(launcher.port !== undefined ? { port: launcher.port } : {}),
    ...(launcher.ca !== undefined ? { ca: launcher.ca } : {}),
    environment: control,
    close: async () => {
      unlist();
      await launcher.close();
    },
  };
}
