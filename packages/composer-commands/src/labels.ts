/**
 * The COPY CONTRACT of the composer commands — every sentence they show, in the person's language. The registry
 * holds ids and syntax only; the `/help` descriptions, the parse problems and each command's outcome are worded by
 * the host's implementation of this interface (VS Code: `vscode.l10n`; the web: its message bundle), ONE place per
 * host, so the executors stay free of copy.
 *
 * It extends brain-embedded's `ComposerDispatchText` (the sentences the dispatch itself words) and
 * `ComposerCommandLabels` (the `/help` descriptions), so one object serves the registry, the dispatch and the executors.
 */
import type { ComposerCommandLabels, ComposerDispatchText } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import type { DetectionNote } from "@builderforce/app-detect";
import type { KitIssue } from "@builderforce/ide-templates/kits";

/** Every sentence `/loc` shows (`loc.ts`). Numbers arrive already formatted. */
export interface LocLabels {
  /** The `/help` description of `/loc`. */
  locDescription: string;
  locFailed(error: string): string;
  locTotals(code: string, tests: string, godFiles: string, files: string): string;
  locTruncated(files: string): string;
  locSkipped(count: string): string;
  locLargest: string;
  locByFolder: string;
  locBaseline(measuredAt: string, commit: string): string;
  locDelta(code: string, percent: string, tests: string, godFiles: string): string;
}

export interface ComposerAccountLabels {
  signedInLabel: string;
  signedOutLabel: string;
}

export interface ComposerCommandText extends ComposerCommandLabels, ComposerDispatchText, LocLabels {
  /** Why a workspace command cannot run with no folder open. */
  noWorkspace: string;

  // /starter-kit
  kitIssues: string;
  /** One `composeKit` issue, worded from its code + params (`noteLabels.ts`). */
  kitIssue(issue: KitIssue): string;
  /**
   * Detection's notes and warnings as reply lines: a "Notes:" heading, then each note worded
   * from its code + params (`noteLabels.ts`); nothing when there are none. The ONE rendering
   * `/manifest init` and `/launch` (no `builderforce.json`) share.
   */
  noteLines(notes: readonly DetectionNote[]): string[];
  /** Nothing was written: these paths are symbolic links or lead outside the workspace folder (`writeContainment.ts`). */
  writeRefused(paths: readonly string[]): string;
  /** Why a write was refused partway (`kitStopped`'s reason for a `WriteRefusedError`). */
  writeRefusedReason: string;
  /** A starter-kit write failed partway: the file, why, and every file already written. */
  kitStopped(file: string, reason: string, written: readonly string[]): string;
  /** Which workspace folder a command works on (several are open). */
  pickFolder: string;
  noFolderChosen: string;
  kitNonEmpty(folder: string, fileCount: number): string;
  kitConflicts(folder: string, fileCount: number, conflicts: readonly string[]): string;
  kitWrite: string;
  kitOverwrite: string;
  kitDeclined(folder: string): string;
  kitWritten(kit: string, fileCount: number, folder: string): string;
  /** Every file of the kit is already in the folder, byte for byte: nothing was written. */
  kitAlreadyInstalled(kit: string, folder: string): string;
  /** The label of the action that runs the same `/starter-kit` line again to finish a partial write. */
  kitRetry: string;
  /** The folder holds a legacy root manifest `file`: the kit's `canonical` supersedes it (delete it, or cancel and move it). */
  kitSupersedesLegacy(file: string, canonical: string): string;
  /** The kit declares no services but would overwrite the app's manifest: its services go, and asking the agent to "add an agent team" keeps them. */
  kitReplacesServices: string;
  services(names: readonly string[]): string;
  resources(names: readonly string[]): string;
  launchHint: string;

  // /manifest init
  manifestDiffTitle: string;
  manifestPreviewTitle: string;
  manifestReplace: string;
  manifestReplaceQuestion: string;
  manifestWrite: string;
  manifestWriteQuestion: string;
  manifestDeclined: string;
  manifestWritten(services: number, resources: number): string;
  /** `/manifest init` stops: the folder's manifest is a legacy root `file`; move it to `canonical` first. */
  manifestInitMoveFirst(file: string, canonical: string): string;

  // /manifest move (`manifestMove.ts`)
  /** The `/help` label of the `move` choice. */
  manifestMoveChoice: string;
  /** The reply action that runs `/manifest move`. */
  manifestMoveAction: string;
  /** The folder's manifest is a legacy root `file`: deprecated, it belongs at `canonical`. */
  manifestLegacy(file: string, canonical: string): string;
  /** Nothing to move: none of these root files exists in the folder. */
  manifestMoveNone(folder: string, files: readonly string[]): string;
  /** Refused: `canonical` already exists, so the root `file` is not moved over it. */
  manifestMoveExists(file: string, canonical: string): string;
  manifestMoveQuestion(file: string, canonical: string, folder: string): string;
  manifestMove: string;
  manifestMoveDeclined: string;
  manifestMoved(file: string, canonical: string): string;
  // The stale `$schema` older versions wrote (`manifestSchema.ts`), removed by /manifest move.
  /** `/launch`: the manifest `file` carries `"$schema": url`, which does not load, so VS Code reports a problem. */
  manifestStaleSchema(file: string, url: string): string;
  /** The reply action that removes it (`/manifest move`). */
  manifestSchemaRemoveAction: string;
  /** Appended to the move question when the moved file loses it. */
  manifestSchemaDropNote(url: string): string;
  manifestSchemaRemoveQuestion(file: string, url: string, folder: string): string;
  manifestSchemaRemove: string;
  manifestSchemaKept: string;
  /** Not removed: `file` changed after it was read, and that edit is never overwritten. */
  manifestSchemaChanged(file: string): string;
  manifestSchemaRemoved(file: string): string;

  // /launch
  /** Why `/launch` is unavailable in a remote extension host (`vscode.env.remoteName`). */
  launchRemote(remoteName: string): string;
  /** A `/launch` environment choice when several folders are open: which folders' manifests declare it. */
  launchEnvironmentIn(environment: string, folders: readonly string[]): string;
  launchDetected: string;
  /** The launcher started and opened: in VS Code's integrated browser, or (`external`) the system browser. */
  launchStarted(folder: string, external: boolean): string;
  launchReopened(folder: string, external: boolean): string;
  /** Why `/launch` opened the system browser instead of VS Code's integrated browser. */
  launchEditorUnavailable: string;
  launchEditorUntrusted: string;
  launchEditorFailed(error: string): string;
  /** The system browser itself could not be opened (or never answered): the link in the reply still works. */
  launchExternalFailed(error: string): string;
  /** The reply's actions: reopen in VS Code's integrated browser, or open in the system browser. */
  launchOpenInEditor: string;
  launchOpenExternal: string;
  /** The integrated browser is there but the certificate is untrusted: `/launch trust`, then open in VS Code. */
  launchTrustAndOpenInEditor: string;
  launchExternalChoice: string;
  launchStopped(folder: string): string;
  launchNotRunning(folder: string): string;
  launchStopChoice: string;
  launchTrustChoice: string;
  launchFailed(error: string): string;
  /** The manifest declares what the local launcher cannot honour (`admitLaunchManifest.ts`). */
  launchCannotScheduleJob(job: string): string;
  launchCannotIsolateChildren: string;
  launchCannotReserveBudget: string;
  /** `/launch <path>` named a file that is not an HTML page. */
  launchNotHtml(file: string): string;
  /** The action that launches that file's folder instead. */
  launchFolderAction: string;
  launchNoSuchPath(path: string): string;
  /** A drive-relative or root-relative path: say to use a full one. */
  launchNeedsFullPath(path: string): string;
  /** `/launch <folder>`: no manifest, no index page, and detection found nothing runnable. */
  launchNothingToRun(folder: string): string;
  /** `/launch <dir>` named a directory that must never be served. */
  launchRootRefused(directory: string): string;
  launchHomeRefused(directory: string): string;
  /** The directory is outside every workspace folder: the person approves serving all of it first. */
  launchOutsideQuestion(directory: string): string;
  launchOutsideApprove: string;
  launchOutsideDeclined(directory: string): string;
  /** The launcher refused the page (`LaunchPageErrorCode`), worded. */
  launchPageProblem(code: string, page: string): string;

  // The launcher's local certificate (`launcherTrust.ts`)
  trustQuestion: string;
  trustApprove: string;
  trustSkip: string;
  trustUntrusted: string;
  trustDone: string;
  trustFailed(error: string): string;
  /** The trust command did not finish in time (a confirmation nobody answered, or a hung tool). */
  trustTimedOut(seconds: number): string;
  trustManual(caCertPath: string): string;
}
