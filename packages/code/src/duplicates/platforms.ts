/**
 * platforms.ts - platform alternatives as DATA: one function written once per architecture (`axpy_neon` / `axpy_avx2`) or per
 * operating system (`stat_linux.go` / `stat_darwin.go`) is not a duplicate to remove but a set of alternatives. A member
 * resolves to an alternative on an axis from whole, lower-cased tokens (never a substring: `warm` is not `arm`) mapped through
 * that axis's WORDS (its alternatives' tokens plus its declared aliases, {@link OS_ALIASES} on `os`):
 * - its FILE STEM: the stem and its `_` `-` `.` parts (`stat_linux` → linux; `axpy_avx2` → x86; `foo_mingw` → win);
 * - on an axis with `nameTokens` (`arch` only) its UNIT NAME: split at camelCase and `_` `:` `.` `-` (`axpyNeon` → arm), so
 *   `macAddress` / `winGame` are never OS code;
 * - each DIRECTORY SEGMENT, never split at camelCase, which names a value only when
 *   (a) it is a Kotlin Multiplatform source-set segment (`sourceSets.ts`: `androidMain`, `iosArm64Main`, `mingwMain`) AND the
 *       member is platform-bound code (`isPlatformBound`, the `os` axis's own gate): its OS on the `os` axis (read by
 *       `osSourceSetOf`, the same function `isPlatformBound` asks) and its arch words on the `arch` axis (`iosArm64Main` → arm,
 *       `iosX64Main` → x86, `iosMain` → none); a JS `iosArm64Main/` copy names nothing there; or
 *   (b) the whole segment is a word of some axis (`linux`, `x86_64`, `mingw`); or, split on `_` `-` `.` with adjacent parts
 *       that rejoin into a COMPOUND word kept whole (a word holding a separator: `x86_64`, `x86-64`), EVERY part is a word of
 *       some axis or a qualifier ({@link PLATFORM_QUALIFIERS}, {@link TARGET_TRIPLE_QUALIFIERS}) and AT LEAST ONE part is a word
 *       (`linux_x64` → linux on os, x86 on arch; `linux_x86_64` → linux, x86; `x86_64-unknown-linux-gnu` → x86, linux;
 *       `os_linux`, `win32-impl` → their OS). Then each part names its own axis's value. Whole segment and split parts apply
 *       to every language.
 *   Every other segment names nothing: `apple_push`, `mac_address`, `windows-store`, `ApplePush`, `windowsHelpers`, and a
 *   segment of qualifiers only (`os_impl`, `gnu_impl`).
 * Two different values on one axis resolve to none. A split also needs at least one member whose alternative its PATH names,
 * and no two members that are an exact copy (equal hash). The `os` axis applies only when EVERY member is OS-bound code
 * (`isPlatformBound`: C, C++, Rust, Go, Swift, C#; Java and Kotlin only under a source-set segment): a JS / Python / Ruby / PHP
 * copy under `ios/` + `android/` runs on one interpreter everywhere, and a JVM copy under a bare `android/` or `ios/` directory
 * is not known to be OS code either, so both stay duplicates. The `arch` axis applies to all, and is tried first. When unsure,
 * a duplicate fails. Pure.
 */

import { duplicateLanguageOf, isPlatformBound, splitCamel } from "./languages.js";
import { archSourceSetOf, directorySegments, OS_ALIASES, OS_ALTERNATIVES, osSourceSetOf } from "./sourceSets.js";
import type { CodeUnit, DuplicateGroup, PlatformSplit } from "./types.js";

export interface PlatformAxis {
  axis: string;
  /** Each alternative and the tokens that name it; a token holding `_` `-` `.` is a COMPOUND word (`x86_64`), kept whole in a segment. */
  alternatives: Readonly<Record<string, readonly string[]>>;
  /** Further words that name an alternative on this axis (`mingw` → win). */
  aliases?: Readonly<Record<string, string>>;
  /** Unit-name tokens count on this axis too (`axpyNeon`); otherwise only path segments and the file stem do. */
  nameTokens: boolean;
  /**
   * The alternatives a Kotlin Multiplatform source-set directory segment names on this axis (`iosArm64Main` → mac / arm). Read
   * only for a platform-bound member (`isPlatformBound`).
   */
  sourceSet: (segment: string) => readonly string[];
  /** The axis splits only OS-bound code: every member must be platform-bound (`isPlatformBound`). */
  boundOnly: boolean;
}

/** Words that may stand beside a platform word in a directory segment without naming anything (`os_linux`, `win32-impl`). */
export const PLATFORM_QUALIFIERS: readonly string[] = ["os", "platform", "arch", "target", "impl"];

/**
 * The vendor and ABI words of a Rust / GNU target triple (`x86_64-unknown-linux-gnu`, `x86_64-pc-windows-msvc`,
 * `arm-none-eabihf`): qualifiers too, naming nothing themselves.
 */
export const TARGET_TRIPLE_QUALIFIERS: readonly string[] = ["unknown", "pc", "gnu", "musl", "msvc", "eabi", "eabihf", "none"];

export const PLATFORM_AXES: readonly PlatformAxis[] = [
  {
    axis: "arch",
    alternatives: {
      arm: ["neon", "aarch64", "arm64", "arm"],
      x86: ["x86", "x86_64", "x86-64", "i686", "i386", "x64", "amd64", "avx", "avx2", "avx512", "sse", "sse2", "sse4"],
      wasm: ["wasm", "wasm32", "simd128"],
    },
    nameTokens: true,
    sourceSet: archSourceSetOf,
    boundOnly: false,
  },
  {
    axis: "os",
    alternatives: OS_ALTERNATIVES,
    aliases: OS_ALIASES,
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
const QUALIFIERS: ReadonlySet<string> = new Set([...PLATFORM_QUALIFIERS, ...TARGET_TRIPLE_QUALIFIERS]);
const SEPARATOR = /[_.-]+/;

/** The COMPOUND words: platform words holding a separator (`x86_64`, `x86-64`), kept whole when a segment is split. */
export const COMPOUND_PLATFORM_WORDS: readonly string[] = [...PLATFORM_WORDS].filter((w) => SEPARATOR.test(w));
const COMPOUNDS: ReadonlySet<string> = new Set(COMPOUND_PLATFORM_WORDS);
/** {@link SEPARATOR}, capturing: a split that keeps the separators between the parts. */
const SEPARATOR_KEPT = new RegExp(`(${SEPARATOR.source})`);
/** The most parts any declared compound word has (`x86_64` → 2): how far {@link segmentParts} looks ahead. */
export const MAX_COMPOUND_PARTS = Math.max(1, ...COMPOUND_PLATFORM_WORDS.map((w) => w.split(SEPARATOR).filter(Boolean).length));

type Named = Pick<CodeUnit, "path" | "name" | "language">;

/** A member is OS-bound code by its language (stamped, else read from its path) and, for Java / Kotlin, its path. */
const boundCode = (unit: Named): boolean => {
  const language = unit.language ?? duplicateLanguageOf(unit.path);
  return language !== undefined && isPlatformBound(language, unit.path);
};

/** A word's `_` / `-` / `.` parts, lower-cased (`x86_64` → `x86`, `64`). */
const wordParts = (lower: string): string[] => lower.split(SEPARATOR).filter(Boolean);

/** A file stem or unit-name word and all its parts, lower-cased (`stat_linux` → `stat_linux`, `stat`, `linux`). */
const wordTokens = (word: string): string[] => {
  const lower = word.toLowerCase();
  return lower ? [lower, ...wordParts(lower)] : [];
};

/**
 * A lower-cased segment's `_` / `-` / `.` parts, where adjacent parts that rejoin (with their own separators) into a compound
 * word stay one part, longest first: `linux_x86_64` → `linux`, `x86_64`; `x86-64_impl` → `x86-64`, `impl`.
 */
function segmentParts(lower: string): string[] {
  const pieces = lower.split(SEPARATOR_KEPT); // even indices are parts, odd ones the separators between them
  const parts: string[] = [];
  for (let i = 0; i < pieces.length; i += 2) {
    if (!pieces[i]) continue;
    let end = i;
    // A compound spans at most MAX_COMPOUND_PARTS parts, so the scan is bounded: linear in the segment, never cubic.
    for (let j = Math.min(pieces.length - 1, i + 2 * (MAX_COMPOUND_PARTS - 1)); j > i; j -= 2) {
      if (COMPOUNDS.has(pieces.slice(i, j + 1).join(""))) { end = j; break; }
    }
    parts.push(pieces.slice(i, end + 1).join(""));
    i = end;
  }
  return parts;
}

/**
 * A directory segment, whole and lower-cased, plus its parts ({@link segmentParts}) only when EVERY part is a platform word or
 * a qualifier and at least one is a platform word (rule (b)): `linux_x64` → `linux_x64`, `linux`, `x64`; `apple_push` and
 * `os_impl` → the whole segment alone, which no axis maps.
 */
export function segmentTokens(segment: string): string[] {
  const lower = segment.toLowerCase();
  if (!lower) return [];
  const parts = segmentParts(lower);
  const named = parts.length > 1
    && parts.every((p) => PLATFORM_WORDS.has(p) || QUALIFIERS.has(p))
    && parts.some((p) => PLATFORM_WORDS.has(p));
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
 * The one alternative `unit` names on `axis`: from its tokens (with its unit name when `withName`) and, for platform-bound
 * code only, from its source-set directory segments; undefined for none, or for two different ones.
 */
function resolve(unit: Named, axis: PlatformAxis, withName: boolean): string | undefined {
  const map = TOKEN_MAPS.get(axis.axis)!;
  const found = new Set<string>();
  for (const token of platformTokens(unit, withName)) {
    const alt = map.get(token);
    if (alt) found.add(alt);
  }
  if (boundCode(unit)) for (const segment of directorySegments(unit.path)) for (const alt of axis.sourceSet(segment)) found.add(alt);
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
