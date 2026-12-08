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
