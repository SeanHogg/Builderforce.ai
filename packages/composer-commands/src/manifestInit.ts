/**
 * `/manifest init` (PRD 31 §W11): detect the app in a workspace folder with the shared
 * `app-detect` pipeline, emit its `builderforce.json` v1, SHOW it (a diff against the
 * current file, or a preview when there is none), and write it only on a modal approval —
 * always at `.builderforce/builderforce.json` (`MANIFEST_PATH`), never at the folder root.
 * A folder whose manifest is still a legacy root file is offered `/manifest move` first
 * (`manifestMove.ts`), so it never ends up with two manifests.
 */
import type { DetectionNote } from "@builderforce/app-detect";
import type { ComposerCommandExecutor } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import type { ComposerCommandText } from "./labels";
import { findFolderManifest, MANIFEST_PATH } from "./manifestLocation";
import { legacyManifestAction } from "./manifestMove";
import { chooseFolder, inFolder, launchFollowUp, type ComposerWorkspacePort, type LaunchFollowUpText } from "./workspacePort";
import { writeRefusedReply } from "./writeContainment";

/** A detected manifest: its text, the ids it declares, and what detection could not express. */
export interface DetectedManifest {
  text: string;
  services: string[];
  resources: string[];
  /** Detection's warnings, then `emitManifest`'s notes — coded, worded by `text.noteLines`. */
  notes: DetectionNote[];
  /** False when detection recognised nothing (the manifest is only its defaults: nothing runnable). Absent ⇒ recognised. */
  recognised?: boolean;
}

/** Detect an app from its files (project-relative POSIX path → text). Pure. */
export type DetectManifest = (files: Map<string, string>) => DetectedManifest;

/** Read a folder's files for detection (bounded; `workspaceFiles.ts`). */
export type ReadFolderFiles = (root: string) => Promise<Map<string, string>>;

/** Show the proposed manifest: a diff against `currentFile` when it exists, else a preview. */
export type ShowManifest = (proposed: string, title: string, currentFile?: string) => Promise<void>;

/** The sentences `/manifest init` words (a host's full `ComposerCommandText` satisfies it). */
export type ManifestInitText = Pick<ComposerCommandText,
  | "pickFolder" | "noFolderChosen" | "writeRefused" | "manifestInitMoveFirst" | "manifestMoveAction" | "manifestPreviewTitle"
  | "manifestDiffTitle" | "manifestWriteQuestion" | "manifestWrite" | "manifestReplaceQuestion" | "manifestReplace"
  | "manifestDeclined" | "manifestWritten" | "services" | "resources" | "noteLines"> & LaunchFollowUpText;

export interface ManifestInitDeps {
  port: ComposerWorkspacePort;
  text: ManifestInitText;
  /** The reply offers `/launch` after a write (default). A host with no `/launch` registered says false. */
  offerLaunch?: boolean;
  readFiles: ReadFolderFiles;
  detect: DetectManifest;
  show: ShowManifest;
}

export function manifestInitExecutor({ port, text, readFiles, detect, show, offerLaunch = true }: ManifestInitDeps): ComposerCommandExecutor {
  return async () => {
    const folder = await chooseFolder(port, text.pickFolder);
    if (!folder) return { kind: "text", tone: "info", lines: [text.noFolderChosen] };
    const found = await findFolderManifest(port, folder);
    if (found?.legacy) {
      return { kind: "text", tone: "info", lines: [text.manifestInitMoveFirst(found.relative, MANIFEST_PATH)], actions: [legacyManifestAction(text)] };
    }
    const detected = detect(await readFiles(folder.path));
    const file = inFolder(folder, MANIFEST_PATH);
    // Refused before the preview and the question: a builderforce.json that is a symbolic link is never written through.
    const refused = await port.checkWrites([file]);
    if (refused.length > 0) return writeRefusedReply(text, refused);
    const current = await port.readText(file);
    let approved: boolean;
    if (current === undefined) {
      await show(detected.text, text.manifestPreviewTitle);
      approved = await port.confirm(text.manifestWriteQuestion, text.manifestWrite);
    } else {
      await show(detected.text, text.manifestDiffTitle, file);
      approved = await port.confirm(text.manifestReplaceQuestion, text.manifestReplace);
    }
    if (!approved) return { kind: "text", tone: "info", lines: [text.manifestDeclined] };
    await port.writeText(file, detected.text);
    const next = launchFollowUp(port, text, offerLaunch);
    return {
      kind: "text",
      tone: "info",
      lines: [
        text.manifestWritten(detected.services.length, detected.resources.length),
        text.services(detected.services),
        text.resources(detected.resources),
        ...text.noteLines(detected.notes),
        ...(next.line === undefined ? [] : [next.line]),
      ],
      ...(next.actions ? { actions: next.actions } : {}),
    };
  };
}
