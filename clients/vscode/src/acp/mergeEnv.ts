/**
 * The process environment with `extra` laid over it. On Windows names are case-insensitive, so an `extra` `Path` REPLACES the
 * inherited `PATH` (one key survives) instead of becoming a second variable the child may read the wrong one of.
 */
export function mergeEnv(
  base: Readonly<Record<string, string | undefined>>,
  extra: Readonly<Record<string, string>>,
  platform: NodeJS.Platform = process.platform,
): Record<string, string | undefined> {
  const merged: Record<string, string | undefined> = { ...base };
  for (const [name, value] of Object.entries(extra)) {
    if (platform === "win32") {
      for (const existing of Object.keys(merged)) if (existing !== name && existing.toUpperCase() === name.toUpperCase()) delete merged[existing];
    }
    merged[name] = value;
  }
  return merged;
}
