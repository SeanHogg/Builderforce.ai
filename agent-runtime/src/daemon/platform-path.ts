import path from "node:path";
import { toPosixPath } from "@builderforce/code/walk";

/** Path rules of the platform the service runs on, which may differ from the host's. */
export function getPathModule(platform: NodeJS.Platform) {
  return platform === "win32" ? path.win32 : path.posix;
}

/** Comparison key of a path: normalized, "/"-separated, and lowercased on Windows. */
export function normalizePathForCompare(input: string, platform: NodeJS.Platform): string {
  const normalized = toPosixPath(getPathModule(platform).normalize(input));
  return platform === "win32" ? normalized.toLowerCase() : normalized;
}
