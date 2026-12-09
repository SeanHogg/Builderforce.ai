/**
 * Where a workspace folder's app manifest lives (PRD 49): `.builderforce/builderforce.json`.
 * A root `builderforce.json` / `bfwc.app.json` an older version left is read as a fallback and
 * never written; `/manifest move` moves it into `.builderforce/`.
 *
 * The names are `app-detect`'s ONE pure statement of the runtime's (`MANIFEST_FILE_NAME`, `MANIFEST_DIR`,
 * `LEGACY_MANIFEST_PATHS`); the extension's manifest contract test pins them to the runtime's own.
 */
import { LEGACY_MANIFEST_PATHS, MANIFEST_DIR, MANIFEST_FILE_NAME } from "@builderforce/app-detect/manifest";
import { inFolder, type ComposerWorkspacePort, type WorkspaceFolderRef } from "./workspacePort";

export const MANIFEST_FILE: string = MANIFEST_FILE_NAME;
export const WORKSPACE_DIR: string = MANIFEST_DIR;
export const LEGACY_MANIFEST_FILES: readonly string[] = LEGACY_MANIFEST_PATHS;

/** The manifest's folder-relative POSIX path: the ONLY path the extension writes. */
export const MANIFEST_PATH = `${WORKSPACE_DIR}/${MANIFEST_FILE}`;

/** Every path a reader tries, canonical first, then each legacy root file. */
export const MANIFEST_READ_ORDER: readonly string[] = [MANIFEST_PATH, ...LEGACY_MANIFEST_FILES];

export interface FolderManifest {
  /** Absolute path. */
  file: string;
  /** Folder-relative POSIX path (`.builderforce/builderforce.json`, or a legacy root name). */
  relative: string;
  /** A root file an older version wrote: read, never written; `/manifest move` moves it. */
  legacy: boolean;
}

/**
 * The folder's manifest: the canonical file when present, else the first legacy root file;
 * undefined when it has none. `order` narrows the search (`LEGACY_MANIFEST_FILES`: a root file only).
 */
export async function findFolderManifest(
  port: ComposerWorkspacePort,
  folder: WorkspaceFolderRef,
  order: readonly string[] = MANIFEST_READ_ORDER,
): Promise<FolderManifest | undefined> {
  for (const relative of order) {
    const file = inFolder(folder, relative);
    if (await port.exists(file)) return { file, relative, legacy: relative !== MANIFEST_PATH };
  }
  return undefined;
}
