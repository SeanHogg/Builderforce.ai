/**
 * Reading and writing a starter kit's files in a workspace folder — the ONE path shared by
 * `/starter-kit` (`starterKit.ts`) and the `workspace_add_agent_team` model tool
 * (`tools/addAgentTeamTool.ts`): the same containment check, the same write order, the same
 * "identical is not a conflict" comparison.
 */
import { inFolder, type ComposerWorkspacePort, type WorkspaceFolderRef } from "./workspacePort";
import { WriteRefusedError, type WriteRefusal } from "./writeContainment";

/** What {@link readKitFile} answers for an entry that exists but cannot be read as text: it equals no kit file, so it conflicts. */
export const UNREADABLE = "\u0000unreadable";

/** The text of a folder-relative file; undefined when there is none, {@link UNREADABLE} when something is there that cannot be read. */
export async function readKitFile(port: ComposerWorkspacePort, folder: WorkspaceFolderRef, relative: string): Promise<string | undefined> {
  const file = inFolder(folder, relative);
  if (!(await port.exists(file))) return undefined;
  return (await port.readText(file)) ?? UNREADABLE;
}

export interface KitFileClasses {
  /** Paths to write: absent, or present with different content (those are also `conflicts`). */
  todo: string[];
  /** Paths already holding exactly the kit's bytes: neither a conflict nor rewritten. */
  identical: string[];
  /** Paths that exist with different (or unreadable) content. */
  conflicts: string[];
}

/** Sort the kit's files by what the folder holds: an identical file is not a conflict, which makes a repeat a no-op and a retry finish the rest. */
export async function classifyKitFiles(
  port: ComposerWorkspacePort,
  folder: WorkspaceFolderRef,
  files: Readonly<Record<string, string>>,
): Promise<KitFileClasses> {
  const classes: KitFileClasses = { todo: [], identical: [], conflicts: [] };
  for (const [file, content] of Object.entries(files)) {
    const existing = await readKitFile(port, folder, file);
    if (existing === content) classes.identical.push(file);
    else {
      classes.todo.push(file);
      if (existing !== undefined) classes.conflicts.push(file);
    }
  }
  return classes;
}

/** Every path BEFORE anything is written: the files the containment rules refuse (a link, a path leading outside the folder). */
export function checkKitWrites(port: ComposerWorkspacePort, folder: WorkspaceFolderRef, relatives: readonly string[]): Promise<WriteRefusal[]> {
  return port.checkWrites(relatives.map((relative) => inFolder(folder, relative)));
}

export interface KitWriteResult {
  /** Folder-relative paths written, in order. */
  written: string[];
  /** The write that stopped the run (the folder changed meanwhile, or a path was refused after all). */
  failure?: { file: string; error: unknown; refused: boolean };
}

/** Write the files in order; stops at the first failure and names it and every file already written. */
export async function writeKitFiles(
  port: ComposerWorkspacePort,
  folder: WorkspaceFolderRef,
  files: Readonly<Record<string, string>>,
): Promise<KitWriteResult> {
  const written: string[] = [];
  for (const [file, content] of Object.entries(files)) {
    try {
      await port.writeText(inFolder(folder, file), content);
    } catch (error) {
      return { written, failure: { file, error, refused: error instanceof WriteRefusedError } };
    }
    written.push(file);
  }
  return { written };
}
