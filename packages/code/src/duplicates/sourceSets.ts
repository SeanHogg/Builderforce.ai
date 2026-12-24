/**
 * sourceSets.ts - the operating systems the duplicate detector knows, and the ONE shape of a Kotlin Multiplatform source-set
 * directory (`androidMain`, `iosArm64Main`, `macosX64Test`, `mingwMain`) that names one of them. DATA plus one matcher, shared
 * by `platforms.ts` (the `os` axis reads a source-set segment as its OS) and `languages.ts` (Java / Kotlin are OS-bound only
 * under such a segment); here so neither imports the other. Strictly conservative: any other camelCase segment (`ApplePush`,
 * `windowsHelpers`, `macAddress`) names no OS. Pure.
 */

/** Each operating system and the whole tokens that name it (the `os` axis's alternatives). */
export const OS_ALTERNATIVES: Readonly<Record<string, readonly string[]>> = {
  mac: ["mac", "macos", "darwin", "apple", "ios"],
  win: ["win", "windows", "win32"],
  linux: ["linux", "unix", "posix", "android"],
};

/** A source-set directory: a lowercase OS word, then any of `archWords`, then one of `suffixes`, nothing else. */
export interface SourceSetShape {
  /** Words a source set may start with that are no alternative token themselves, mapped to their alternative (`mingw` → win). */
  aliases: Readonly<Record<string, string>>;
  /** The capitalised target words that may follow the OS word (`iosSimulatorArm64Main`). */
  archWords: readonly string[];
  /** The source-set kinds that end the segment. */
  suffixes: readonly string[];
}

/** Kotlin Multiplatform's source-set names (`<target><Kind>`), the one shape the detector accepts. */
export const KMP_SOURCE_SET: SourceSetShape = {
  aliases: { mingw: "win", tvos: "mac", watchos: "mac" },
  archWords: ["Simulator", "Device", "Arm32", "Arm64", "Hfp", "X64", "X86"],
  suffixes: ["Main", "Test"],
};

/** The OS alternative a directory segment of `shape` names, given `alternatives`; undefined for any other segment. */
export function sourceSetMatcher(
  shape: SourceSetShape,
  alternatives: Readonly<Record<string, readonly string[]>>,
): (segment: string) => string | undefined {
  const osOf = new Map<string, string>(Object.entries(shape.aliases));
  for (const [alt, tokens] of Object.entries(alternatives)) for (const token of tokens) osOf.set(token, alt);
  const pattern = new RegExp(`^([a-z][a-z0-9]*?)(?:${shape.archWords.join("|")})*(?:${shape.suffixes.join("|")})$`);
  return (segment) => {
    const os = pattern.exec(segment)?.[1];
    return os === undefined ? undefined : osOf.get(os);
  };
}

/** The OS a Kotlin Multiplatform source-set segment names (`iosArm64Main` → mac); undefined for any other segment. */
export const osSourceSetOf = sourceSetMatcher(KMP_SOURCE_SET, OS_ALTERNATIVES);

/** A path's directory segments (`\` read as `/`), the file name dropped. */
export const directorySegments = (path: string): string[] => path.replace(/\\/g, "/").split("/").slice(0, -1);
