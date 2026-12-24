/**
 * sourceSets.ts - the operating systems the duplicate detector knows ({@link OS_ALTERNATIVES} and {@link OS_ALIASES}, the
 * `os` axis's words everywhere: directory segments, file stems and source sets), and the ONE shape of a Kotlin Multiplatform
 * source-set directory (`androidMain`, `iosArm64Main`, `macosX64Test`, `mingwMain`, `androidUnitTest`) that names one of them.
 * DATA plus ONE reader ({@link kmpSourceSetOf}): `platforms.ts` reads a source-set segment's OS (`os` axis, through
 * {@link osSourceSetOf}) and its arch words (`arch` axis), and `languages.ts` (Java / Kotlin are OS-bound only under such a
 * segment) asks the same {@link osSourceSetOf}; here so neither imports the other. Strictly conservative: any other camelCase
 * segment (`ApplePush`, `windowsHelpers`, `macAddress`) names nothing. Pure.
 */

/** Each operating system and the whole tokens that name it (the `os` axis's alternatives). */
export const OS_ALTERNATIVES: Readonly<Record<string, readonly string[]>> = {
  mac: ["mac", "macos", "darwin", "apple", "ios"],
  win: ["win", "windows", "win32"],
  linux: ["linux", "unix", "posix", "android"],
};

/**
 * Further words that name an operating system, mapped to its alternative (`mingw` → win): the `os` axis's aliases, read the
 * same way as {@link OS_ALTERNATIVES} wherever they stand (a `mingw/` directory, a `foo_mingw.c` stem, a `mingwX64Main` source set).
 */
export const OS_ALIASES: Readonly<Record<string, string>> = { mingw: "win", tvos: "mac", watchos: "mac" };

/** A source-set directory: a lowercase OS word, then any of `archWords`, then one of `suffixes`, nothing else. */
export interface SourceSetShape {
  /** Words a source set may start with that are no alternative token themselves, mapped to their alternative ({@link OS_ALIASES}). */
  aliases: Readonly<Record<string, string>>;
  /**
   * The capitalised target words that may follow the OS word (`iosSimulatorArm64Main`), each mapped to the `arch` alternative
   * it names (`Arm64` → arm), or null for a word that names no architecture (`Simulator`, `Native`).
   */
  archWords: Readonly<Record<string, string | null>>;
  /** The source-set kinds that end the segment. */
  suffixes: readonly string[];
}

/** Kotlin Multiplatform's source-set names (`<target><Kind>`), the one shape the detector accepts. */
export const KMP_SOURCE_SET: SourceSetShape = {
  aliases: OS_ALIASES,
  archWords: {
    Simulator: null, Device: null, Hfp: null, Native: null,
    Arm32: "arm", Arm64: "arm", X64: "x86", X86: "x86",
  },
  suffixes: ["Main", "Test", "UnitTest", "InstrumentedTest"],
};

/** What a source-set segment names: its OS alternative and the arch alternatives of its arch words (distinct, in order). */
export interface SourceSetTarget {
  os: string;
  arches: readonly string[];
}

/** The reader of `shape`: a directory segment → its {@link SourceSetTarget} given the OS `alternatives`; undefined for any other segment. */
export function sourceSetReader(
  shape: SourceSetShape,
  alternatives: Readonly<Record<string, readonly string[]>>,
): (segment: string) => SourceSetTarget | undefined {
  const osOf = new Map<string, string>(Object.entries(shape.aliases));
  for (const [alt, tokens] of Object.entries(alternatives)) for (const token of tokens) osOf.set(token, alt);
  const words = Object.keys(shape.archWords).join("|");
  const pattern = new RegExp(`^([a-z][a-z0-9]*?)((?:${words})*)(?:${shape.suffixes.join("|")})$`);
  const wordPattern = new RegExp(words, "g");
  return (segment) => {
    const match = pattern.exec(segment);
    const os = match ? osOf.get(match[1]!) : undefined;
    if (os === undefined) return undefined;
    const arches = (match![2]!.match(wordPattern) ?? []).flatMap((word) => shape.archWords[word] ?? []);
    return { os, arches: [...new Set(arches)] };
  };
}

/** The ONE Kotlin Multiplatform source-set reader (`iosArm64Main` → mac, [arm]); undefined for any other segment. */
export const kmpSourceSetOf = sourceSetReader(KMP_SOURCE_SET, OS_ALTERNATIVES);

/** The OS a Kotlin Multiplatform source-set segment names (`iosArm64Main` → mac); undefined for any other segment. */
export const osSourceSetOf = (segment: string): string | undefined => kmpSourceSetOf(segment)?.os;

/** The arch alternatives a Kotlin Multiplatform source-set segment names (`iosArm64Main` → [arm]); empty for any other segment. */
export const archSourceSetOf = (segment: string): readonly string[] => kmpSourceSetOf(segment)?.arches ?? [];

/** A path's directory segments (`\` read as `/`), the file name dropped. */
export const directorySegments = (path: string): string[] => path.replace(/\\/g, "/").split("/").slice(0, -1);
