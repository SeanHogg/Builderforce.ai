/**
 * platforms.ts - platform alternatives as DATA: one function written once per architecture (`axpy_neon` / `axpy_avx2`) or per
 * operating system (`stat_linux.go` / `stat_darwin.go`) is not a duplicate to remove but a set of alternatives. A member
 * resolves to an alternative on an axis from whole tokens (case-insensitive, never a substring: `warm` is not `arm`) of its
 * directory segments and its file stem (split on `_` `-` `.`), plus, on an axis that allows it (`arch` only), its unit name
 * (also split at camelCase): `macAddress` / `winGame` are not OS code. A directory segment is never split at camelCase, with one
 * declared exception: on the `os` axis a segment of the Kotlin Multiplatform source-set shape (`sourceSets.ts`: a lowercase OS
 * word, optional arch words, then `Main` / `Test`: `androidMain`, `iosArm64Main`, `mingwMain`) names its OS. Every other
 * segment is one whole token (`ApplePush`, `WindowsStore`, `macAddress`, `windowsHelpers` name no OS): when unsure, a duplicate
 * fails. A split also needs at least one member whose alternative its PATH names, and no two members that are an exact copy
 * (equal hash). The `os` axis applies only when EVERY member is OS-bound code (`isPlatformBound`: C, C++, Rust, Go, Swift, C#;
 * Java and Kotlin only under a source-set segment of that same shape): a JS / Python / Ruby / PHP copy under `ios/` +
 * `android/` runs on one interpreter everywhere, and a JVM copy under a bare `android/` or `ios/` directory is not known to be
 * OS code either, so both stay duplicates. The `arch` axis applies to all. Pure.
 */

import { duplicateLanguageOf, isPlatformBound, splitCamel } from "./languages.js";
import { directorySegments, KMP_SOURCE_SET, OS_ALTERNATIVES, sourceSetMatcher, type SourceSetShape } from "./sourceSets.js";
import type { CodeUnit, DuplicateGroup, PlatformSplit } from "./types.js";

export interface PlatformAxis {
  axis: string;
  /** Each alternative and the tokens that name it. */
  alternatives: Readonly<Record<string, readonly string[]>>;
  /** Unit-name tokens count on this axis too (`axpyNeon`); otherwise only path segments and the file stem do. */
  nameTokens: boolean;
  /**
   * A directory segment of this shape names the alternative its leading word does (`iosArm64Main` → mac); no other segment is
   * split. Absent: segments count only as whole tokens.
   */
  sourceSet?: SourceSetShape;
  /** The axis splits only OS-bound code: every member must be platform-bound (`isPlatformBound`). */
  boundOnly: boolean;
}

export const PLATFORM_AXES: readonly PlatformAxis[] = [
  {
    axis: "arch",
    alternatives: {
      arm: ["neon", "aarch64", "arm64", "arm"],
      x86: ["x86", "x86_64", "amd64", "avx", "avx2", "avx512", "sse", "sse2", "sse4"],
      wasm: ["wasm", "wasm32", "simd128"],
    },
    nameTokens: true,
    boundOnly: false,
  },
  {
    axis: "os",
    alternatives: OS_ALTERNATIVES,
    nameTokens: false,
    sourceSet: KMP_SOURCE_SET,
    boundOnly: true,
  },
];

const AXES: ReadonlyMap<string, PlatformAxis> = new Map(PLATFORM_AXES.map((a) => [a.axis, a]));

/** Per axis: token → alternative. */
const TOKEN_MAPS: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map(PLATFORM_AXES.map((a) => [
  a.axis,
  new Map(Object.entries(a.alternatives).flatMap(([alt, tokens]) => tokens.map((t) => [t, alt] as [string, string]))),
]));

/** Per axis with a source-set shape: directory segment → the alternative it names. */
const SOURCE_SETS: ReadonlyMap<string, (segment: string) => string | undefined> = new Map(PLATFORM_AXES.flatMap((a) =>
  a.sourceSet ? [[a.axis, sourceSetMatcher(a.sourceSet, a.alternatives)] as const] : []));

type Named = Pick<CodeUnit, "path" | "name" | "language">;

/** A member is OS-bound code by its language (stamped, else read from its path) and, for Java / Kotlin, its path. */
const boundCode = (unit: Named): boolean => {
  const language = unit.language ?? duplicateLanguageOf(unit.path);
  return language !== undefined && isPlatformBound(language, unit.path);
};

/** A word and its `_` / `-` / `.` parts, lower-cased (`x86_64` → `x86_64`, `x86`, `64`). */
const wordTokens = (word: string): string[] => {
  const lower = word.toLowerCase();
  return lower ? [lower, ...lower.split(/[_.-]+/).filter(Boolean)] : [];
};

/** A unit's directory segments, whole, and its file stem. */
function pathWords(path: string): string[] {
  const file = path.replace(/\\/g, "/").split("/").pop() ?? "";
  const dot = file.lastIndexOf(".");
  return [...directorySegments(path), dot > 0 ? file.slice(0, dot) : file];
}

/** Every whole token a unit is named by: directory segments (never split at camelCase), file stem and, unless `withName` is false, unit name. */
export function platformTokens(unit: Named, withName = true): Set<string> {
  const words = [...pathWords(unit.path), ...(withName ? splitCamel(unit.name).split(/[_:.\s-]+/) : [])];
  return new Set(words.flatMap(wordTokens));
}

/**
 * The one alternative `unit` names on `axis`: from its tokens (with its unit name when `withName`) and, on an axis with a
 * source-set shape, from its source-set directory segments; undefined for none, or for two different ones.
 */
function resolve(unit: Named, axis: PlatformAxis, withName: boolean): string | undefined {
  const map = TOKEN_MAPS.get(axis.axis)!;
  const found = new Set<string>();
  for (const token of platformTokens(unit, withName)) {
    const alt = map.get(token);
    if (alt) found.add(alt);
  }
  const sourceSetOf = SOURCE_SETS.get(axis.axis);
  if (sourceSetOf) {
    for (const segment of directorySegments(unit.path)) {
      const alt = sourceSetOf(segment);
      if (alt) found.add(alt);
    }
  }
  return found.size === 1 ? [...found][0] : undefined;
}

/** The one alternative `unit` resolves to on `axis` (from its path, and its name where the axis allows); undefined for none or two. */
export function platformOf(unit: Named, axis: string): string | undefined {
  const found = AXES.get(axis);
  return found ? resolve(unit, found, found.nameTokens) : undefined;
}

/** The alternative `unit`'s path alone (segments, source sets and stem) names on `axis`. */
const pathPlatformOf = (unit: Named, axis: PlatformAxis): string | undefined => resolve(unit, axis, false);

/**
 * The axis the units split along, one distinct alternative per unit (at least two) and at least one of them named by its path:
 * the first axis of {@link PLATFORM_AXES} where that holds (an OS-bound-only axis also needs every member OS-bound). Undefined
 * when two units share an alternative, one has none, only unit names carry the alternatives, or some member is not OS code on
 * the `os` axis: then the group is a real duplicate.
 */
export function platformSplitOf(units: readonly Named[]): PlatformSplit | undefined {
  if (units.length < 2) return undefined;
  for (const axis of PLATFORM_AXES) {
    if (axis.boundOnly && !units.every(boundCode)) continue;
    const alts = units.map((u) => platformOf(u, axis.axis));
    if (alts.some((a) => a === undefined)) continue;
    const distinct = new Set(alts as string[]);
    if (distinct.size !== units.length) continue;
    if (!units.some((u) => pathPlatformOf(u, axis) !== undefined)) continue;
    return { axis: axis.axis, alternatives: [...distinct].sort() };
  }
  return undefined;
}

/**
 * A `near` or `same-name` group whose member units split along a platform axis, as a `platform-alternative` group (same
 * anchor, members and lines); any other group, `exact` always, unchanged. A group with two members of one hash keeps its match:
 * an exact copy inside it (`stat_linux.go` == `stat_darwin.go`) is a real duplicate, whatever the platforms.
 */
export function asPlatformAlternative(group: DuplicateGroup, units: readonly Pick<CodeUnit, "path" | "name" | "hash" | "language">[]): DuplicateGroup {
  if (group.match !== "near" && group.match !== "same-name") return group;
  if (new Set(units.map((u) => u.hash)).size !== units.length) return group;
  const platform = platformSplitOf(units);
  if (!platform) return group;
  return { ...group, id: `platform-alternative:${group.anchor}`, match: "platform-alternative", platform };
}
