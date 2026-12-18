/**
 * registry/overrides.ts — merges a repo's parsed `.builderforce/delta.json` (passed in as DATA; this
 * package never reads a file) over the built-in {@link DeltaRegistries}.
 *
 * SECURITY: the host MUST pass the BEFORE side's file (the baseline), never the working tree's — a run
 * must not weaken its own gate; editing the file in a run is the blocking `delta-config-changed` finding.
 *
 * The shape is validated; unknown keys and invalid entries are DROPPED and reported as codes
 * (`unknown-key:<k>`, `invalid:<k>` / `invalid:<k>.<entry>`, `unsafe-regex:<k>.<reason>`), never thrown,
 * so a bad repo file degrades to the defaults instead of failing a run's finalization. Repo regexes must
 * pass {@link unsafeRegex} (length, star height, no quantified alternation, no back-references).
 * `benchmarks` and `dynamic` are accepted and reserved for the dynamic tier (C6.2, C8.4; parsed by
 * `dynamic/schedule.ts` `dynamicPolicyOf`); they do not change the registries.
 *
 * Merge: `guards` per name (the repo's rank wins); `capabilities`, `taintSources`, `taintSinks`,
 * `taintSanitizers` (call forms only, by sink kind or `*`), `insecureConfig` (regexes, gated like `io`) and
 * `strideCoverage` (STRIDE categories → identifiers) per group (union; at most {@link MAX_OVERRIDE_GROUPS}
 * groups of {@link MAX_OVERRIDE_ENTRIES} entries, each ≤ 120 chars); `weakCrypto`, `io`, `suppressions`,
 * `blocking` union (built-ins first, at most {@link MAX_OVERRIDE_ENTRIES}); `matchers` replaces the
 * whole class list (strength classes cannot be merged without reordering them); `cacheable.reads` /
 * `cacheable.readThrough` union per list; `layers` replaces the (empty) default list, each entry validated
 * (`name`, regex `include` / `exclude` gated by {@link unsafeRegex}, `forbid` / `mayImport` string lists);
 * `kindSwitch`, `presentational` and `ui` union per list field and replace a count ({@link mergedSpec});
 * `regressionPrefix` replaces.
 */

import type { DeltaRegistries, LayerSpec } from '../contract.js';
import { unsafeRegex } from './safeRegex.js';
import { STRIDE_CATEGORIES } from './stride.js';

export interface OverrideResult {
    registries: DeltaRegistries;
    /** Sorted codes of what was ignored. */
    dropped: string[];
}

const KNOWN_KEYS: ReadonlySet<string> = new Set([
    'guards', 'capabilities', 'weakCrypto', 'io', 'suppressions', 'matchers', 'blocking',
    'taintSources', 'taintSinks', 'taintSanitizers', 'insecureConfig', 'strideCoverage',
    'cacheable', 'maxParams', 'layers', 'kindSwitch', 'presentational', 'ui', 'regressionPrefix',
]);
/** Accepted, validated elsewhere (C6.2 benchmarks), not merged into the registries. */
const RESERVED_KEYS: ReadonlySet<string> = new Set(['benchmarks', 'dynamic']);
const REGEX_KEYS: ReadonlySet<string> = new Set(['weakCrypto', 'io']);
/** `{ group: entries[] }` registries merged per group (union, built-ins first). */
type GroupKey = 'capabilities' | 'taintSources' | 'taintSinks' | 'taintSanitizers' | 'insecureConfig' | 'strideCoverage';
const GROUP_KEYS: ReadonlySet<string> = new Set<GroupKey>(['capabilities', 'taintSources', 'taintSinks', 'taintSanitizers', 'insecureConfig', 'strideCoverage']);
/** Literal entry forms are text, never compiled as given; this bounds what one scan alternation holds. */
const MAX_ENTRY_LENGTH = 120;
/** Groups one override key may add, and entries one group may add: a repo file cannot balloon a scan. */
export const MAX_OVERRIDE_GROUPS = 32;
export const MAX_OVERRIDE_ENTRIES = 64;
const STRIDE_KEYS: ReadonlySet<string> = new Set(STRIDE_CATEGORIES);
const IDENT = /^[A-Za-z_$][\w$]*$/;
/** A sanitizer is a call: `name(` or `.name(` (a member path allowed), nothing else. */
const CALL_FORM = /^\.?[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\($/;
const GROUP_NAME = /^(?:\*|[A-Za-z0-9_-]{1,40})$/;

/** Per-group validation of one override group's entries; `undefined` = the whole group is invalid. */
function validGroup(key: GroupKey, group: string, entries: unknown, dropped: string[]): string[] | undefined {
    if (!isStringList(entries) || entries.length > MAX_OVERRIDE_ENTRIES || !GROUP_NAME.test(group)) return undefined;
    if (!entries.every((e) => e.length <= MAX_ENTRY_LENGTH)) return undefined;
    if (key === 'strideCoverage') return STRIDE_KEYS.has(group) && entries.every((e) => IDENT.test(e)) ? entries : undefined;
    if (key === 'taintSanitizers') return entries.every((e) => CALL_FORM.test(e)) ? entries : undefined;
    if (key === 'insecureConfig') {
        return entries.filter((s) => { const why = unsafeRegex(s); if (why) dropped.push(`unsafe-regex:${key}.${why}`); return !why; });
    }
    return entries;
}

/** The `layers` entry at `index`, or `undefined` after recording why it was dropped (`invalid:layers.<index>` / `unsafe-regex:layers.<name>`). */
function validLayer(entry: unknown, index: number, dropped: string[]): LayerSpec | undefined {
    const invalid = (): undefined => { dropped.push(`invalid:layers.${index}`); return undefined; };
    if (!isRecord(entry) || typeof entry.name !== 'string' || !GROUP_NAME.test(entry.name) || typeof entry.include !== 'string' || !entry.include) return invalid();
    const { name, include, exclude, forbid, mayImport, why } = entry;
    if (exclude !== undefined && (typeof exclude !== 'string' || !exclude)) return invalid();
    if (why !== undefined && typeof why !== 'string') return invalid();
    const lists = [forbid, mayImport].filter((l) => l !== undefined);
    if (!lists.every((l) => isStringList(l) && l.length <= MAX_OVERRIDE_ENTRIES && l.every((e) => e.length <= MAX_ENTRY_LENGTH))) return invalid();
    if ([include, exclude].some((pattern) => pattern !== undefined && unsafeRegex(pattern))) {
        dropped.push(`unsafe-regex:layers.${name}`);
        return undefined;
    }
    return {
        name, include,
        ...(exclude !== undefined ? { exclude } : {}),
        ...(forbid !== undefined ? { forbid: forbid as string[] } : {}),
        ...(mayImport !== undefined ? { mayImport: mayImport as string[] } : {}),
        ...(why !== undefined ? { why } : {}),
    };
}

/** How one field of an object-of-lists spec (`kindSwitch`, `presentational`, `ui`) is validated. */
type FieldKind = 'glob' | 'regex' | 'ident' | 'attr' | 'count';
type SpecKey = 'kindSwitch' | 'presentational' | 'ui';
const SPEC_FIELDS: Readonly<Record<SpecKey, Readonly<Record<string, FieldKind>>>> = {
    kindSwitch: { members: 'ident', minBranches: 'count' },
    presentational: { include: 'glob', exclude: 'glob', calls: 'regex', imports: 'regex' },
    ui: { include: 'glob', exclude: 'glob', textAttributes: 'attr', colourExempt: 'regex' },
};
const ATTR = /^[A-Za-z][\w-]*$/;

/**
 * An object-of-lists spec merged over its built-ins: each list field unions (built-ins first, at most
 * {@link MAX_OVERRIDE_ENTRIES}), a `count` field replaces. A field of the wrong shape is dropped as
 * `invalid:<key>.<field>`; a repo regex that fails {@link unsafeRegex} as `unsafe-regex:<key>.<reason>`.
 */
function mergedSpec<K extends SpecKey>(key: K, base: DeltaRegistries[K], value: unknown, dropped: string[]): DeltaRegistries[K] {
    if (!isRecord(value)) { dropped.push(`invalid:${key}`); return base; }
    const fields = SPEC_FIELDS[key];
    const next: Record<string, unknown> = { ...base };
    for (const [field, entries] of Object.entries(value)) {
        const kind = fields[field];
        if (kind === 'count') {
            if (typeof entries === 'number' && Number.isSafeInteger(entries) && entries > 1) next[field] = entries;
            else dropped.push(`invalid:${key}.${field}`);
            continue;
        }
        if (!kind || !isStringList(entries) || entries.length > MAX_OVERRIDE_ENTRIES || !entries.every((e) => e.length <= MAX_ENTRY_LENGTH)
            || (kind === 'ident' && !entries.every((e) => IDENT.test(e))) || (kind === 'attr' && !entries.every((e) => ATTR.test(e)))) {
            dropped.push(`invalid:${key}.${field}`);
            continue;
        }
        const valid = kind === 'regex'
            ? entries.filter((s) => { const why = unsafeRegex(s); if (why) dropped.push(`unsafe-regex:${key}.${why}`); return !why; })
            : entries;
        next[field] = union(base[field as keyof DeltaRegistries[K]] as readonly string[], valid);
    }
    return next as DeltaRegistries[K];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string' && s.length > 0);
const union = (base: readonly string[], extra: readonly string[]): string[] => [...new Set([...base, ...extra])];

export function withOverrides(base: DeltaRegistries, raw: unknown): OverrideResult {
    const dropped: string[] = [];
    if (raw === undefined || raw === null) return { registries: base, dropped };
    if (!isRecord(raw)) return { registries: base, dropped: ['invalid:root'] };

    const next: { -readonly [K in keyof DeltaRegistries]: DeltaRegistries[K] } = { ...base };
    for (const key of Object.keys(raw).sort()) {
        const value = raw[key];
        if (RESERVED_KEYS.has(key)) continue;
        if (!KNOWN_KEYS.has(key)) { dropped.push(`unknown-key:${key}`); continue; }

        if (key === 'maxParams') {
            if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) next.maxParams = value;
            else dropped.push('invalid:maxParams');
        } else if (key === 'guards') {
            if (!isRecord(value)) { dropped.push('invalid:guards'); continue; }
            const guards: Record<string, number> = { ...base.guards };
            for (const [name, rank] of Object.entries(value)) {
                if (typeof rank === 'number' && Number.isFinite(rank) && /^[A-Za-z_$][\w$]*$/.test(name)) guards[name] = rank;
                else dropped.push(`invalid:guards.${name}`);
            }
            next.guards = guards;
        } else if (key === 'cacheable') {
            // `{ reads?: name[], readThrough?: name[] }`, each list unioned over the built-ins; names are identifiers.
            if (!isRecord(value)) { dropped.push('invalid:cacheable'); continue; }
            const merged = { reads: [...base.cacheable.reads], readThrough: [...base.cacheable.readThrough] };
            for (const [list, names] of Object.entries(value)) {
                if ((list === 'reads' || list === 'readThrough') && isStringList(names) && names.every((n) => IDENT.test(n))) merged[list] = union(merged[list], names);
                else dropped.push(`invalid:cacheable.${list}`);
            }
            next.cacheable = merged;
        } else if (GROUP_KEYS.has(key)) {
            const groupKey = key as GroupKey;
            if (!isRecord(value)) { dropped.push(`invalid:${key}`); continue; }
            const baseGroups = base[groupKey];
            const groups: Record<string, readonly string[]> = { ...baseGroups };
            const entriesOf = Object.entries(value);
            if (entriesOf.length > MAX_OVERRIDE_GROUPS) { dropped.push(`invalid:${key}`); continue; }
            for (const [group, entries] of entriesOf) {
                const valid = validGroup(groupKey, group, entries, dropped);
                if (valid) groups[group] = union(baseGroups[group] ?? [], valid);
                else dropped.push(`invalid:${key}.${group}`);
            }
            next[groupKey] = groups;
        } else if (key === 'layers') {
            if (!Array.isArray(value) || value.length > MAX_OVERRIDE_GROUPS) { dropped.push('invalid:layers'); continue; }
            next.layers = value.flatMap((entry: unknown, i) => validLayer(entry, i, dropped) ?? []);
        } else if (key === 'kindSwitch' || key === 'presentational' || key === 'ui') {
            Object.assign(next, { [key]: mergedSpec(key, base[key], value, dropped) });
        } else if (key === 'regressionPrefix') {
            if (typeof value === 'string' && value.trim() !== '' && value.length <= 40) next.regressionPrefix = value;
            else dropped.push('invalid:regressionPrefix');
        } else if (key === 'matchers') {
            if (Array.isArray(value) && value.length > 0 && value.every(isStringList)) next.matchers = value.map((c) => [...c]);
            else dropped.push('invalid:matchers');
        } else {
            const listKey = key as 'weakCrypto' | 'io' | 'suppressions' | 'blocking';
            if (!isStringList(value) || value.length > MAX_OVERRIDE_ENTRIES) { dropped.push(`invalid:${key}`); continue; }
            const valid = REGEX_KEYS.has(key)
                ? value.filter((s) => { const why = unsafeRegex(s); if (why) dropped.push(`unsafe-regex:${key}.${why}`); return !why; })
                : value;
            next[listKey] = union(base[listKey], valid);
        }
    }
    return { registries: next, dropped: [...new Set(dropped)].sort() };
}
