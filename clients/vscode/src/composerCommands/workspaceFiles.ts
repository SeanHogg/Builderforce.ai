/**
 * A workspace folder's text files, bounded, for app detection (`/manifest init`, and
 * `/launch` with no manifest). The SELECTION (excluded directories, caps, binaries, only the manifest of
 * `.builderforce/`, read first) is `collectDetectionFiles` in `@builderforce/composer-commands`, the one the web runs
 * too; this file is only how a folder on disk is listed and read. The limits and exclusions passed are the LOCAL
 * LAUNCHER's own (`EXCLUDED_DIRECTORIES`, `PROJECT_LIMITS`), so detection sees the same tree the launcher serves.
 */
import { lstat, readdir, readFile } from "node:fs/promises";
import * as path from "node:path";
import { EXCLUDED_DIRECTORIES, PROJECT_LIMITS } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { collectDetectionFiles, type DetectionFileLimits, type DetectionFileSource, type DetectionReport } from "@builderforce/composer-commands";

export type WorkspaceFileLimits = DetectionFileLimits;
export type WorkspaceFileReport = DetectionReport;

const absent = (error: unknown): boolean => {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
};

/** A folder on disk as a detection source: a link or a device is never followed out of the folder. */
function folderSource(root: string): DetectionFileSource {
  const at = (relative: string): string => path.join(root, ...relative.split("/").filter(Boolean));
  return {
    list: async (dir) => (await readdir(at(dir), { withFileTypes: true })).map((entry) => ({
      name: entry.name,
      kind: entry.isDirectory() ? "directory" : entry.isFile() ? "file" : "other",
    })),
    size: async (relative, probe) => {
      try {
        const info = await lstat(at(relative));
        return info.isFile() ? info.size : undefined;
      } catch (error) {
        if (probe && absent(error)) return undefined;
        throw error;
      }
    },
    read: (relative) => readFile(at(relative), "utf8"),
  };
}

/** Project-relative POSIX path → text (see `collectDetectionFiles`). */
export function readWorkspaceFiles(
  root: string,
  report: WorkspaceFileReport,
  limits: WorkspaceFileLimits = PROJECT_LIMITS,
): Promise<Map<string, string>> {
  return collectDetectionFiles(folderSource(root), report, { limits, excluded: EXCLUDED_DIRECTORIES });
}
