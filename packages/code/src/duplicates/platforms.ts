/**
 * platforms.ts - platform alternatives as DATA: one function written once per architecture (`axpy_neon` / `axpy_avx2`) or per
 * operating system (`stat_linux.go` / `stat_darwin.go`) is not a duplicate to remove but a set of alternatives. A member
 * resolves to an alternative on an axis from whole, lower-cased tokens (never a substring: `warm` is not `arm`) mapped through
 * that axis's words (its alternatives' tokens plus its declared aliases):
 * - its FILE STEM: the stem and its `_` `-` `.` parts (`stat_linux` → linux; `axpy_avx2` → x86);
 * - on an axis with `nameTokens` (`arch` only) its UNIT NAME: split at camelCase and `_` `:` `.` `-` (`axpyNeon` → arm), so
 *   `macAddress` / `winGame` are never OS code;
 * - each DIRECTORY SEGMENT, never split at camelCase, which names a value only when
 *   (a) it is a Kotlin Multiplatform source-set segment (`sourceSets.ts`: `androidMain`, `iosArm64Main`, `mingwMain`): its OS
 *       on the `os` axis (read by `osSourceSetOf`, the same function `isPlatformBound` asks) and its arch words on the `arch`
 *       axis (`iosArm64Main` → arm, `iosX64Main` → x86, `iosMain` → none); or
 *   (b) the whole segment is a word of some axis (`linux`, `x86_64`), or, split on `_` `-` `.`, EVERY part is a word of some
 *       axis or a {@link PLATFORM_QUALIFIERS} word (`linux_x64` → linux on os, x86 on arch; `os_linux`, `win32-impl` → their
 *       OS). Then each part names its own axis's value.
 *   Every other segment names nothing: `apple_push`, `mac_address`, `windows-store`, `ApplePush`, `windowsHelpers`.
 * Two different values on one axis resolve to none. A split also needs at least one member whose alternative its PATH names,
 * and no two members that are an exact copy (equal hash). The `os` axis applies only when EVERY member is OS-bound code
 * (`isPlatformBound`: C, C++, Rust, Go, Swift, C#; Java and Kotlin only under a source-set segment): a JS / Python / Ruby / PHP
 * copy under `ios/` + `android/` runs on one interpreter everywhere, and a JVM copy under a bare `android/` or `ios/` directory
 * is not known to be OS code either, so both stay duplicates. The `arch` axis applies to all, and is tried first. When unsure,
 * a duplicate fails. Pure.
 */

import { duplicateLanguageOf, isPlatformBound, splitCamel } from "./languages.js";
import { archSourceSetOf, directorySegments, KMP_SOURCE_SET, OS_ALTERNATIVES, osSourceSetOf } from "./sourceSets.js";
import type { CodeUnit, DuplicateGroup, PlatformSplit } from "./types.js";

export interface PlatformAxis {
  axis: string;
  /** Each alternative and the tokens that name it. */
  alternatives: Readonly<Record<string, readonly string[]>>;
  /** Further words that name an alternative on this axis (`mingw` → win). */
  aliases?: Readonly<Record<string, string>>;
  /** Unit-name tokens count on this axis too (`axpyNeon`); otherwise only path segments and the file stem do. */
  nameTokens: boolean;
  /** The alternatives a Kotlin Multiplatform source-set directory segment names on this axis (`iosArm64Main` → mac / arm). */
  sourceSet: (segment: string) => readonly string[];
  /** The axis splits only OS-bound code: every member must be platform-bound (`isPlatformBound`). */
  boundOnly: boolean;
}

/** Words that may stand beside a platform word in a directory segment without naming anything (`os_linux`, `win32-impl`). */
export const PLATFORM_QUALIFIERS: readonly string[] = ["os", "platform", "arch", "target", "impl"];

export const PLATFORM_AXES: readonly PlatformAxis[] = [
  {
    axis: "arch",
    alternatives: {
      arm: ["neon", "aarch64", "arm64", "arm"],
      x86: ["x86", "x86_64", "x64", "amd64", "avx", "avx2", "avx512", "sse", "sse2", "sse4"],
      wasm: ["wasm", "wasm32", "simd128"],
    },
    nameTokens: true,
    sourceSet: archSourceSetOf,
    boundOnly: false,
  },
  {
    axis: "os",
    alternatives: OS_ALTERNATIVES,
    aliases: KMP_SOURCE_SET.aliases,
    nameTokens: false,
    sourceSet: (segment) => {
      const os = osSourceSetOf(segment);
      return os === undefined ? [] : [os];
    },
    boundOnly: true,
  },
];

const AXES: ReadonlyMap<string, PlatformAxis> = new Map(PLATFORM_AXES.map((a) => [a.axis, a]));

/** Per axis: word (alternative token or alias) → alternative. */
const TOKEN_MAPS: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map(PLATFORM_AXES.map((a) => [
  a.axis,
  new Map([
    ...Object.entries(a.alternatives).flatMap(([alt, tokens]) => tokens.map((t) => [t, alt] as [string, string])),
    ...Object.entries(a.aliases ?? {}),
  ]),
]));

/** Every word of every axis: a directory-segment part must be one of these or a qualifier. */
const PLATFORM_WORDS: ReadonlySet<string> = new Set([...TOKEN_MAPS.values()].flatMap((m) => [...m.keys()]));
const QUALIFIERS: ReadonlySet<string> = new Set(PLATFORM_QUALIFIERS);

type Named = Pick<CodeUnit, "path" | "name" | "language">;

/** A member is OS-bound code by its language (stamped, else read from its path) and, for Java / Kotlin, its path. */
const boundCode = (unit: Named): boolean => {
  const language = unit.language ?? duplicateLanguageOf(unit.path);
  return language !== undefined && isPlatformBound(language, unit.path);
};

/** A word's `_` / `-` / `.` parts, lower-cased (`x86_64` → `x86`, `64`). */
const wordParts = (lower: string): string[] => lower.split(/[_.-]+/).filter(Boolean);

/** A file stem or unit-name word and all its parts, lower-cased (`stat_linux` → `stat_linux`, `stat`, `linux`). */
const wordTokens = (word: string): string[] => {
  const lower = word.toLowerCase();
  return lower ? [lower, ...wordParts(lower)] : [];
};

/**
 * A directory segment, whole and lower-cased, plus its parts only when EVERY part is a platform word or a qualifier (rule (b)):
 * `linux_x64` → `linux_x64`, `linux`, `x64`; `apple_push` → `apple_push` alone, which no axis maps.
 */
export function segmentTokens(segment: string): string[] {
  const lower = segment.toLowerCase();
  if (!lower) return [];
  const parts = wordParts(lower);
  const named = parts.length > 1 && parts.every((p) => PLATFORM_WORDS.has(p) || QUALIFIERS.has(p));
  return named ? [lower, ...parts] : [lower];
}

/** A path's file stem. */
const fileStem = (path: string): string => {
  const file = path.replace(/\\/g, "/").split("/").pop() ?? "";
  const dot = file.lastIndexOf(".");
  return dot > 0 ? file.slice(0, dot) : file;
};

/** Every whole token a unit is named by: its directory segments ({@link segmentTokens}), file stem and, unless `withName` is false, unit name. */
export function platformTokens(unit: Named, withName = true): Set<string> {
  const names = withName ? splitCamel(unit.name).split(/[_:.\s-]+/) : [];
  return new Set([
    ...directorySegments(unit.path).flatMap(segmentTokens),
    ...[fileStem(unit.path), ...names].flatMap(wordTokens),
  ]);
}

/**
 * The one alternative `unit` names on `axis`: from its tokens (with its unit name when `withName`) and from its source-set
 * directory segments; undefined for none, or for two different ones.
 */
function resolve(unit: Named, axis: PlatformAxis, withName: boolean): string | undefined {
  const map = TOKEN_MAPS.get(axis.axis)!;
  const found = new Set<string>();
  for (const token of platformTokens(unit, withName)) {
    const alt = map.get(token);
    if (alt) found.add(alt);
  }
  for (const segment of directorySegments(unit.path)) for (const alt of axis.sourceSet(segment)) found.add(alt);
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
