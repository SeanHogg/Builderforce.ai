/**
 * platforms.ts - platform alternatives as DATA: one function written once per architecture (`axpy_neon` / `axpy_avx2`) or per
 * operating system (`stat_linux.go` / `stat_darwin.go`) is not a duplicate to remove but a set of alternatives. A member
 * resolves to an alternative on an axis from whole tokens (case-insensitive, never a substring: `warm` is not `arm`) of its
 * directory segments and its file stem (split on `_` `-` `.`), plus, on an axis that allows it (`arch` only), its unit name
 * (also split at camelCase): `macAddress` / `winGame` are not OS code. A split also needs at least one member whose
 * alternative its PATH names, and no two members that are an exact copy (equal hash). Pure.
 */

import type { CodeUnit, DuplicateGroup, PlatformSplit } from "./types.js";

export interface PlatformAxis {
  axis: string;
  /** Each alternative and the tokens that name it. */
  alternatives: Readonly<Record<string, readonly string[]>>;
  /** Unit-name tokens count on this axis too (`axpyNeon`); otherwise only path segments and the file stem do. */
  nameTokens: boolean;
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
  },
  {
    axis: "os",
    alternatives: {
      mac: ["mac", "macos", "darwin", "apple", "ios"],
      win: ["win", "windows", "win32"],
      linux: ["linux", "unix", "posix", "android"],
    },
    nameTokens: false,
  },
];

const AXES: ReadonlyMap<string, PlatformAxis> = new Map(PLATFORM_AXES.map((a) => [a.axis, a]));

/** Per axis: token → alternative. */
const TOKEN_MAPS: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map(PLATFORM_AXES.map((a) => [
  a.axis,
  new Map(Object.entries(a.alternatives).flatMap(([alt, tokens]) => tokens.map((t) => [t, alt] as [string, string]))),
]));

type Named = Pick<CodeUnit, "path" | "name">;

/** A word and its `_` / `-` / `.` parts, lower-cased (`x86_64` → `x86_64`, `x86`, `64`). */
const wordTokens = (word: string): string[] => {
  const lower = word.toLowerCase();
  return lower ? [lower, ...lower.split(/[_.-]+/).filter(Boolean)] : [];
};

/** camelCase boundaries become `_` (`axpyNeon` → `axpy_Neon`, `sumNEONFast` → `sum_NEON_Fast`). */
const splitCamel = (name: string): string =>
  name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2");

/** The whole tokens of a unit's directory segments and file stem. */
function pathWords(path: string): string[] {
  const segments = path.replace(/\\/g, "/").split("/");
  const file = segments.pop() ?? "";
  const dot = file.lastIndexOf(".");
  return [...segments, dot > 0 ? file.slice(0, dot) : file];
}

/** Every whole token a unit is named by: directory segments, file stem and, unless `withName` is false, unit name. */
export function platformTokens(unit: Named, withName = true): Set<string> {
  const words = [...pathWords(unit.path), ...(withName ? splitCamel(unit.name).split(/[_:.\s-]+/) : [])];
  return new Set(words.flatMap(wordTokens));
}

/** The one alternative `tokens` name on `axis`; undefined for none, or for two different ones. */
function resolve(tokens: Iterable<string>, map: ReadonlyMap<string, string>): string | undefined {
  const found = new Set<string>();
  for (const token of tokens) {
    const alt = map.get(token);
    if (alt) found.add(alt);
  }
  return found.size === 1 ? [...found][0] : undefined;
}

/** The one alternative `unit` resolves to on `axis` (from its path, and its name where the axis allows); undefined for none or two. */
export function platformOf(unit: Named, axis: string): string | undefined {
  const map = TOKEN_MAPS.get(axis);
  if (!map) return undefined;
  return resolve(platformTokens(unit, AXES.get(axis)!.nameTokens), map);
}

/** The alternative `unit`'s path alone (segments and stem) names on `axis`. */
const pathPlatformOf = (unit: Named, map: ReadonlyMap<string, string>): string | undefined =>
  resolve(platformTokens(unit, false), map);

/**
 * The axis the units split along, one distinct alternative per unit (at least two) and at least one of them named by its path:
 * the first axis of {@link PLATFORM_AXES} where that holds. Undefined when two units share an alternative, one has none, or
 * only unit names carry the alternatives: then the group is a real duplicate.
 */
export function platformSplitOf(units: readonly Named[]): PlatformSplit | undefined {
  if (units.length < 2) return undefined;
  for (const { axis } of PLATFORM_AXES) {
    const alts = units.map((u) => platformOf(u, axis));
    if (alts.some((a) => a === undefined)) continue;
    const distinct = new Set(alts as string[]);
    if (distinct.size !== units.length) continue;
    const map = TOKEN_MAPS.get(axis)!;
    if (!units.some((u) => pathPlatformOf(u, map) !== undefined)) continue;
    return { axis, alternatives: [...distinct].sort() };
  }
  return undefined;
}

/**
 * A `near` or `same-name` group whose member units split along a platform axis, as a `platform-alternative` group (same
 * anchor, members and lines); any other group, `exact` always, unchanged. A group with two members of one hash keeps its match:
 * an exact copy inside it (`stat_linux.go` == `stat_darwin.go`) is a real duplicate, whatever the platforms.
 */
export function asPlatformAlternative(group: DuplicateGroup, units: readonly Pick<CodeUnit, "path" | "name" | "hash">[]): DuplicateGroup {
  if (group.match !== "near" && group.match !== "same-name") return group;
  if (new Set(units.map((u) => u.hash)).size !== units.length) return group;
  const platform = platformSplitOf(units);
  if (!platform) return group;
  return { ...group, id: `platform-alternative:${group.anchor}`, match: "platform-alternative", platform };
}
