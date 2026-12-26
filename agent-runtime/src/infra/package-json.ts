import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

/** `dir/package.json` as `T` (unchecked), or null when it is missing or not valid JSON. */
export function readPackageJsonSync<T>(dir: string): T | null {
  try {
    return JSON.parse(fsSync.readFileSync(path.join(dir, "package.json"), "utf-8")) as T;
  } catch {
    // error-logging: absent-on-failure; a directory without a readable manifest is not a package
    return null;
  }
}

export async function readPackageVersion(root: string): Promise<string | null> {
  try {
    const raw = await fs.readFile(path.join(root, "package.json"), "utf-8");
    const parsed = JSON.parse(raw) as { version?: string };
    return typeof parsed?.version === "string" ? parsed.version : null;
  } catch {
    return null;
  }
}

export async function readPackageName(root: string): Promise<string | null> {
  try {
    const raw = await fs.readFile(path.join(root, "package.json"), "utf-8");
    const parsed = JSON.parse(raw) as { name?: string };
    const name = parsed?.name?.trim();
    return name ? name : null;
  } catch {
    return null;
  }
}
