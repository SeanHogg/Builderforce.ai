/**
 * Which of a workspace's files app detection reads (`/manifest init`, and `/launch` with no manifest), and within what
 * limits — ONE selection every host uses. A host supplies HOW to list and read (a folder on disk; a web workspace's
 * store); the rules are here: the excluded directories, the caps on file count, per-file and total bytes, binary files
 * skipped, and of `.builderforce/` only the manifest, read first so the caps never cut it.
 *
 * The limits and exclusions mirror the local launcher's own (`PROJECT_LIMITS`, `EXCLUDED_DIRECTORIES`), so detection sees
 * the tree the launcher serves; the editor passes the launcher's constants and a contract test pins these defaults to them.
 */
import { MANIFEST_PATH, WORKSPACE_DIR } from "./manifestLocation";

export interface DetectionFileLimits {
  maxFiles: number;
  maxFileBytes: number;
  maxTotalBytes: number;
}

/** The caps detection reads under (the launcher's `PROJECT_LIMITS`). */
export const DETECTION_FILE_LIMITS: DetectionFileLimits = {
  maxFiles: 30_000,
  maxFileBytes: 8 * 1024 * 1024,
  maxTotalBytes: 200 * 1024 * 1024,
};

/** Directory names detection never reads, wherever they sit in the tree (the launcher's `EXCLUDED_DIRECTORIES`). */
export const DETECTION_EXCLUDED_DIRECTORIES: readonly string[] = [
  "node_modules", ".git", "dist", ".next", "bin", "obj", "vendor", "__pycache__",
  ".venv", ".vscode-test", ".wrangler", ".turbo", ".gradle",
];

export interface DetectionEntry {
  name: string;
  /** Anything but a file or a directory (a link, a device) is never followed. */
  kind: "file" | "directory" | "other";
}

/** How a host lists and reads its files. Paths are project-relative POSIX (`""` is the root). */
export interface DetectionFileSource {
  /** What is directly in a directory; rejects when it cannot be listed. */
  list(dir: string): Promise<DetectionEntry[]>;
  /**
   * A regular file's size in bytes, or undefined when there is no such regular file. `probe`: the path is read without a
   * listing, so its absence is normal. Rejects when it cannot be examined.
   */
  size(relative: string, probe: boolean): Promise<number | undefined>;
  read(relative: string): Promise<string>;
}

/** A directory or file that could not be read: reported, and detection goes on without it. */
export type DetectionReport = (error: unknown, relativePath: string) => void;

/** Whether detection walks into this directory (`path` is project-relative): not an excluded name, and not `.builderforce/`. */
export function isDetectionDirectory(path: string, excluded: ReadonlySet<string> = new Set(DETECTION_EXCLUDED_DIRECTORIES)): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return !excluded.has(name) && path !== WORKSPACE_DIR;
}

/** Whether detection may read this project-relative file: no excluded directory above it, and nothing of `.builderforce/` but the manifest. */
export function isDetectionFile(path: string, excluded: ReadonlySet<string> = new Set(DETECTION_EXCLUDED_DIRECTORIES)): boolean {
  if (path === MANIFEST_PATH) return true;
  const parts = path.split("/");
  return parts.slice(0, -1).every((_, index) => isDetectionDirectory(parts.slice(0, index + 1).join("/"), excluded));
}

export interface CollectDetectionOptions {
  limits?: DetectionFileLimits;
  excluded?: readonly string[];
}

/**
 * Project-relative POSIX path → text. A binary file (a NUL byte) or one over the caps is skipped. An unreadable
 * subdirectory or file never aborts detection: it is reported and left out. The root itself being unreadable rejects.
 */
export async function collectDetectionFiles(
  source: DetectionFileSource,
  report: DetectionReport,
  options: CollectDetectionOptions = {},
): Promise<Map<string, string>> {
  const limits = options.limits ?? DETECTION_FILE_LIMITS;
  const excluded = new Set(options.excluded ?? DETECTION_EXCLUDED_DIRECTORIES);
  const files = new Map<string, string>();
  let total = 0;

  const readOne = async (relative: string, probe = false): Promise<void> => {
    let size: number | undefined;
    let text: string;
    try {
      size = await source.size(relative, probe);
      if (size === undefined || size > limits.maxFileBytes || total + size > limits.maxTotalBytes) return;
      text = await source.read(relative);
    } catch (error) {
      report(error, relative);
      return;
    }
    if (text.includes("\u0000")) return;
    files.set(relative, text);
    total += size;
  };

  // The manifest first, so the caps never cut it; the rest of `.builderforce/` (hooks, logs, the extension's own state)
  // is not the app, so detection never walks it.
  await readOne(MANIFEST_PATH, true);
  const queue: string[] = [""];
  while (queue.length > 0 && files.size < limits.maxFiles) {
    const dir = queue.shift()!;
    let entries: DetectionEntry[];
    try {
      entries = await source.list(dir);
    } catch (error) {
      if (dir === "") throw error;
      report(error, dir);
      continue;
    }
    for (const entry of entries) {
      if (files.size >= limits.maxFiles) break;
      const relative = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.kind === "directory") {
        if (isDetectionDirectory(relative, excluded)) queue.push(relative);
      } else if (entry.kind === "file") {
        await readOne(relative);
      }
    }
  }
  return files;
}
