/**
 * `/starter-kit <kit> [--with <extra,...>]` (PRD 31 §W11): `composeKit` from the
 * `ide-templates` part registry, written into a workspace folder.
 *
 * - A kit with issues (a fragment conflict, a part that needs another) writes NOTHING.
 * - Idempotent and retryable: a kit file already holding the kit's exact bytes is not a conflict and is not
 *   rewritten; when every file is identical nothing is written and the reply says so; a write that stops
 *   partway offers the same command again, which finishes the rest. The write path is `kitFiles.ts`, shared
 *   with the `workspace_add_agent_team` tool.
 * - A folder holding anything besides `.git` / `.vscode` / `.builderforce` (the folder the
 *   extension itself creates) needs a modal approval first, which names every file that would
 *   be overwritten. Declined ⇒ nothing is written. Only the emptiness test ignores those
 *   folders: a kit file already there is still a conflict.
 * - A path that is a symbolic link, or leads outside the folder, writes NOTHING and is
 *   named in the reply (`writeContainment.ts`). Every path is checked first; a write that
 *   still fails partway (the folder changed meanwhile) names the file and every file
 *   already written.
 * - A legacy root manifest (`builderforce.json` / `bfwc.app.json`) is named in the approval and
 *   the reply: the kit's `.builderforce/builderforce.json` supersedes it (delete it, or cancel and
 *   `/manifest move` it to keep it).
 * - In a remote extension host the reply offers no `/launch` (it cannot run there).
 */
import { composeKit, type ComposedKit } from "@builderforce/ide-templates/kits";
import type { ComposerCommandExecutor } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import type { ComposerCommandText } from "./labels";
import { chooseFolder, launchFollowUp, type ComposerWorkspacePort, type LaunchFollowUpText } from "./workspacePort";
import { writeRefusedReply } from "./writeContainment";
import { checkKitWrites, classifyKitFiles, writeKitFiles } from "./kitFiles";
import { STARTER_KIT_COMMAND_ID } from "./entries";
import { findFolderManifest, LEGACY_MANIFEST_FILES, MANIFEST_PATH, WORKSPACE_DIR } from "./manifestLocation";

/**
 * Entries a fresh folder may already hold: version control, editor settings and the extension's
 * own folder (`.builderforce/`: its hooks and directives — and the kit's manifest goes there too).
 */
const IGNORED_ENTRIES = new Set([".git", ".vscode", WORKSPACE_DIR]);
/** How many conflicting paths the approval names before eliding the rest. */
const MAX_LISTED_CONFLICTS = 20;

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The sentences `/starter-kit` words (a host's full `ComposerCommandText` satisfies it). */
export type StarterKitText = Pick<ComposerCommandText,
  | "kitIssues" | "kitIssue" | "pickFolder" | "noFolderChosen" | "writeRefused" | "writeRefusedReason" | "kitStopped"
  | "kitNonEmpty" | "kitConflicts" | "kitWrite" | "kitOverwrite" | "kitDeclined" | "kitWritten" | "kitAlreadyInstalled"
  | "kitRetry" | "kitSupersedesLegacy" | "kitReplacesServices" | "services" | "resources"> & LaunchFollowUpText;

export interface StarterKitDeps {
  port: ComposerWorkspacePort;
  text: StarterKitText;
  /**
   * End a written kit with the `/launch` hint and its follow-up button (default true). A host with no `/launch`
   * (a web page that registers none) passes false and the reply ends without either.
   */
  offerLaunch?: boolean;
  /**
   * After a kit was written (not when it was already installed, declined or stopped): what the host did about it, as
   * extra reply lines before the follow-up — the web restarts the app's run so it reads the kit's agents.
   */
  onWritten?: (kit: ComposedKit) => Promise<readonly string[]>;
}

/** The line that runs this install again: identical files are skipped, so it completes what a partial write left. */
const retryCommand = (kitId: string, extras: readonly string[]): string =>
  `/${STARTER_KIT_COMMAND_ID} ${kitId}${extras.length > 0 ? ` --with ${extras.join(",")}` : ""}`;

export function starterKitExecutor({ port, text, offerLaunch = true, onWritten }: StarterKitDeps): ComposerCommandExecutor {
  return async (args) => {
    const kitId = String(args.kit);
    const extras = Array.isArray(args.with) ? args.with : typeof args.with === "string" ? [args.with] : [];
    const kit = composeKit(kitId, extras);
    if (kit.issues.length > 0) {
      return { kind: "text", tone: "error", lines: [text.kitIssues, ...kit.issues.map(text.kitIssue)] };
    }
    const folder = await chooseFolder(port, text.pickFolder);
    if (!folder) return { kind: "text", tone: "info", lines: [text.noFolderChosen] };

    const paths = Object.keys(kit.files);
    // Every path is checked BEFORE anything is written or asked: one refused path writes none.
    const refused = await checkKitWrites(port, folder, paths);
    if (refused.length > 0) return writeRefusedReply(text, refused);
    // A file already holding the kit's exact bytes is neither a conflict nor rewritten: that is what makes a repeat install
    // a no-op and a retry after a partial write finish the rest.
    const { todo, identical: identicalFiles, conflicts } = await classifyKitFiles(port, folder, kit.files);
    const identical = new Set(identicalFiles);
    if (todo.length === 0) return { kind: "text", tone: "info", lines: [text.kitAlreadyInstalled(kitId, folder.name)] };
    // The top-level entries the kit's own identical files made (an earlier, partly written run) are not someone else's content.
    const ours = new Set([...identical].map((file) => file.split("/")[0]!));
    const occupied = (await port.listDir(folder.path)).some((name) => !IGNORED_ENTRIES.has(name) && !ours.has(name));
    // Checked even in an "empty" folder: a kit file inside an ignored folder (`.builderforce/builderforce.json`) is still a conflict.
    // A legacy root manifest stops being read once the kit's `.builderforce/builderforce.json` exists: said before and after.
    const legacy = await findFolderManifest(port, folder, LEGACY_MANIFEST_FILES);
    const superseded = legacy ? [text.kitSupersedesLegacy(legacy.relative, MANIFEST_PATH)] : [];
    // A services-less kit (an agent team) overwriting the app's manifest drops its services: said in the approval, with the way to keep them.
    const dropsServices = Object.keys(kit.manifest.services).length === 0 && conflicts.includes(MANIFEST_PATH) ? [text.kitReplacesServices] : [];
    if (occupied || conflicts.length > 0) {
      const listed = conflicts.length > MAX_LISTED_CONFLICTS
        ? [...conflicts.slice(0, MAX_LISTED_CONFLICTS), "…"]
        : conflicts;
      const [question, approve] = conflicts.length > 0
        ? [text.kitConflicts(folder.name, todo.length, listed), text.kitOverwrite]
        : [text.kitNonEmpty(folder.name, todo.length), text.kitWrite];
      const approved = await port.confirm([question, ...dropsServices, ...superseded].join(" "), approve);
      if (!approved) return { kind: "text", tone: "info", lines: [text.kitDeclined(folder.name)] };
    }

    const { written, failure } = await writeKitFiles(port, folder, Object.fromEntries(todo.map((file) => [file, kit.files[file]!])));
    if (failure) {
      // A write refused (or failing) partway: name the file, and every file already written; running the line again finishes the rest.
      const reason = failure.refused ? text.writeRefusedReason : messageOf(failure.error);
      return {
        kind: "text",
        tone: "error",
        lines: [text.kitStopped(failure.file, reason, written)],
        actions: [{ label: text.kitRetry, command: retryCommand(kitId, extras) }],
      };
    }
    const afterWrite = onWritten ? await onWritten(kit) : [];
    const next = launchFollowUp(port, text, offerLaunch);
    return {
      kind: "text",
      tone: "info",
      lines: [
        text.kitWritten(kitId, written.length, folder.name),
        text.services(Object.keys(kit.manifest.services)),
        text.resources(Object.keys(kit.manifest.resources ?? {})),
        ...superseded,
        ...afterWrite,
        ...(next.line === undefined ? [] : [next.line]),
      ],
      ...(next.actions ? { actions: next.actions } : {}),
    };
  };
}
