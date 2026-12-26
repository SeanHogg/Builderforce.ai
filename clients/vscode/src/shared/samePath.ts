import * as path from "node:path";

const normalized = (p: string): string => {
  const resolved = path.resolve(p).replace(/[\\/]+$/, "");
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
};

/** Whether two paths name the same file or folder: resolved, a trailing separator ignored, and letter case ignored on Windows. */
export const samePath = (a: string, b: string): boolean => normalized(a) === normalized(b);
