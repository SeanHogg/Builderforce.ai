/**
 * platforms.ts - platform alternatives as DATA: one function written once per architecture (`axpy_neon` / `axpy_avx2`) or per
 * operating system (`stat_linux.go` / `stat_darwin.go`) is not a duplicate to remove but a set of alternatives. A member
 * resolves to an alternative on an axis from whole tokens (case-insensitive, never a substring: `warm` is not `arm`) of its
 * directory segments, its file stem (split on `_` `-` `.`) and its unit name (also split at camelCase). Pure.
 */

import type { CodeUnit, DuplicateGroup, PlatformSplit } from "./types.js";

export interface PlatformAxis {
  axis: string;
  /** Each alternative and the tokens that name it. */
  alternatives: Readonly<Record<string, readonly string[]>>;
}

export const PLATFORM_AXES: readonly PlatformAxis[] = [
  {
    axis: "arch",
    alternatives: {
      arm: ["neon", "aarch64", "arm64", "arm"],
      x86: ["x86", "x86_64", "amd64", "avx", "avx2", "avx512", "sse", "sse2", "sse4"],
      wasm: ["wasm", "wasm32", "simd128"],
    },
  },
  {
    axis: "os",
    alternatives: {
      mac: ["mac", "macos", "darwin", "apple", "ios"],
      win: ["win", "windows", "win32"],
      linux: ["linux", "unix", "posix", "android"],
    },
  },
];

/** Per axis: token → alternative. */
const TOKEN_MAPS: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map(PLATFORM_AXES.map((a) => [
  a.axis,
  new Map(Object.entries(a.alternatives).flatMap(([alt, tokens]) => tokens.map((t) => [t, alt] as [string, string]))),
]));

/** A word and its `_` / `-` / `.` parts, lower-cased (`x86_64` → `x86_64`, `x86`, `64`). */
const wordTokens = (word: string): string[] => {
  const lower = word.toLowerCase();
  return lower ? [lower, ...lower.split(/[_.-]+/).filter(Boolean)] : [];
};

/** camelCase boundaries become `_` (`axpyNeon` → `axpy_Neon`, `sumNEONFast` → `sum_NEON_Fast`). */
const splitCamel = (name: string): string =>
  name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2");

/** Every whole token a unit is named by: directory segments, file stem, unit name. */
export function platformTokens(unit: Pick<CodeUnit, "path" | "name">): Set<string> {
  const segments = unit.path.replace(/\\/g, "/").split("/");
  const file = segments.pop() ?? "";
  const dot = file.lastIndexOf(".");
  const stem = dot > 0 ? file.slice(0, dot) : file;
  const words = [...segments, stem, ...splitCamel(unit.name).split(/[_:.\s-]+/)];
  return new Set(words.flatMap(wordTokens));
}

/** The one alternative `unit` resolves to on `axis`; undefined for none, or for two different ones. */
export function platformOf(unit: Pick<CodeUnit, "path" | "name">, axis: string): string | undefined {
  const map = TOKEN_MAPS.get(axis);
  if (!map) return undefined;
  const found = new Set<string>();
  for (const token of platformTokens(unit)) {
    const alt = map.get(token);
    if (alt) found.add(alt);
  }
  return found.size === 1 ? [...found][0] : undefined;
}

/**
 * The axis the units split along, one distinct alternative per unit (at least two): the first axis of {@link PLATFORM_AXES}
 * where that holds. Undefined when two units share an alternative or one has none: then the group is a real duplicate.
 */
export function platformSplitOf(units: readonly Pick<CodeUnit, "path" | "name">[]): PlatformSplit | undefined {
  if (units.length < 2) return undefined;
  for (const { axis } of PLATFORM_AXES) {
    const alts = units.map((u) => platformOf(u, axis));
    if (alts.some((a) => a === undefined)) continue;
    const distinct = new Set(alts as string[]);
    if (distinct.size === units.length) return { axis, alternatives: [...distinct].sort() };
  }
  return undefined;
}

/**
 * A `near` or `same-name` group whose member units split along a platform axis, as a `platform-alternative` group (same
 * anchor, members and lines); any other group, `exact` always, unchanged.
 */
export function asPlatformAlternative(group: DuplicateGroup, units: readonly Pick<CodeUnit, "path" | "name">[]): DuplicateGroup {
  if (group.match !== "near" && group.match !== "same-name") return group;
  const platform = platformSplitOf(units);
  if (!platform) return group;
  return { ...group, id: `platform-alternative:${group.anchor}`, match: "platform-alternative", platform };
}
