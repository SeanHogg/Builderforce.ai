import * as path from "node:path";

/** What a PATH lookup reads: the environment, the OS flavour, and whether a path is a file (injected, so the lookup is pure). */
export interface PathLookup {
  env: Readonly<Record<string, string | undefined>>;
  platform: NodeJS.Platform;
  isFile: (candidate: string) => Promise<boolean>;
}

/** What Windows runs when a command has no extension of its own (`PATHEXT`'s own default). */
const DEFAULT_PATHEXT = ".COM;.EXE;.BAT;.CMD";

/** An environment variable by name; Windows names are case-insensitive (`Path`, `PATH`). */
function envValue(env: PathLookup["env"], name: string, platform: NodeJS.Platform): string | undefined {
  if (platform !== "win32") return env[name];
  const key = Object.keys(env).find((k) => k.toUpperCase() === name.toUpperCase());
  return key === undefined ? undefined : env[key];
}

/** The full file names `name` can be run as: itself on POSIX; on Windows its extension-less name plus each PATHEXT extension. */
function candidateNames(name: string, platform: NodeJS.Platform, pathExt: string[]): string[] {
  if (platform !== "win32") return [name];
  const hasKnownExt = pathExt.some((ext) => name.toUpperCase().endsWith(ext.toUpperCase()));
  return hasKnownExt ? [name] : pathExt.map((ext) => `${name}${ext}`);
}

/**
 * The file `name` resolves to the way a shell would run it, or undefined when nothing on PATH is that command. A name with a
 * directory part (absolute or relative) is checked where it points instead of searched for. On Windows each PATHEXT extension is
 * tried in order (`claude` finds `claude.cmd`), because the extension-less file next to it is a script Windows cannot run.
 */
export async function findOnPath(name: string, lookup: PathLookup): Promise<string | undefined> {
  const { platform } = lookup;
  const flavour = platform === "win32" ? path.win32 : path.posix;
  const pathExt = platform === "win32"
    ? (envValue(lookup.env, "PATHEXT", platform) || DEFAULT_PATHEXT).split(";").map((e) => e.trim()).filter(Boolean)
    : [];
  const names = candidateNames(name, platform, pathExt);
  const hasDirectory = flavour.isAbsolute(name) || name.includes("/") || (platform === "win32" && name.includes("\\"));
  const directories = hasDirectory ? [""] : (envValue(lookup.env, "PATH", platform) ?? "").split(flavour.delimiter).filter(Boolean);
  for (const directory of directories) {
    for (const candidate of names) {
      const full = directory ? flavour.join(directory, candidate) : candidate;
      if (await lookup.isFile(full)) return full;
    }
  }
  return undefined;
}
