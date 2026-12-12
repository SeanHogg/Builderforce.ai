/**
 * rules/quality/layerBoundary.ts — `layer-boundary` (ilities.flexibility, warn): an import that crosses the
 * architecture layers a repo declares in `.builderforce/delta.json` (`layers`, {@link LayerSpec}). A file's
 * layer is the first whose `include` matches its repo-relative POSIX path without extension (and `exclude`
 * does not); a file in no layer is always allowed. A hit is an import of a `forbid`den specifier, or a
 * relative import of a file in another layer its `mayImport` does not list. Type-only imports never count.
 *
 * The ratchet: `stateSides` compares both sides, so a violation that already existed persists and only one the
 * run INTRODUCED is reported. Ported from Universal Code's layer-imports check. Pure: no `node:path` (Worker build); relative specifiers resolve through `support/testedModules.ts`.
 */

import type { DeltaRule, LayerSpec, RuleInput } from '../../contract.js';
import { isTestPath, perInput, type TextView } from '../support/files.js';
import { importsOf } from '../support/imports.js';
import { stateSides, type Hit } from '../support/stateRule.js';
import { resolveRelative } from '../support/testedModules.js';

interface CompiledLayer {
    spec: LayerSpec;
    include: RegExp;
    exclude?: RegExp;
}

function compileLayer(spec: LayerSpec): CompiledLayer | undefined {
    try {
        return { spec, include: new RegExp(spec.include), ...(spec.exclude ? { exclude: new RegExp(spec.exclude) } : {}) };
    } catch {
        // error-logging: a pattern that does not compile is dropped (the rule degrades to the remaining layers), never thrown into a run's finalization.
        return undefined;
    }
}

const compiled = (input: RuleInput): readonly CompiledLayer[] =>
    perInput(input, 'layers', () => input.registries.layers.flatMap((spec) => compileLayer(spec) ?? []));

const withoutExtension = (p: string): string => p.replace(/\.[^/.]+$/, '');

/** The layer of a repo-relative POSIX path without extension, if any. */
export function layerOf(rel: string, layers: readonly CompiledLayer[]): CompiledLayer | undefined {
    return layers.find((l) => l.include.test(rel) && !l.exclude?.test(rel));
}

const isForbidden = (specifier: string, forbid: readonly string[]): boolean => {
    const s = specifier.replace(/^node:/, '');
    return forbid.some((f) => s === f || (f.endsWith('/') && s.startsWith(f)));
};

function hitsOf(view: TextView, layers: readonly CompiledLayer[]): Hit[] {
    const path = view.sidePath.replace(/\\/g, '/');
    const own = layerOf(withoutExtension(path), layers)?.spec;
    if (!own) return [];
    const hits: Hit[] = [];
    for (const i of importsOf(view)) {
        if (i.typeOnly) continue;
        const at = { offset: i.offset, length: i.length };
        if (own.forbid && isForbidden(i.specifier, own.forbid)) {
            hits.push({ ...at, key: `${own.name}->${i.specifier}`, params: { layer: own.name, imports: i.specifier, reason: own.why ?? 'forbidden import' } });
            continue;
        }
        if (!own.mayImport || !i.specifier.startsWith('.')) continue;
        const other = layerOf(withoutExtension(resolveRelative(path, i.specifier)), layers)?.spec;
        if (!other || other.name === own.name || own.mayImport.includes(other.name)) continue;
        hits.push({ ...at, key: `${own.name}->${other.name}`, params: { layer: own.name, imports: other.name, reason: own.why ?? `${own.name} may not import ${other.name}` } });
    }
    return hits;
}

export const layerBoundary: DeltaRule = {
    id: 'layer-boundary',
    version: 1,
    dimension: 'ilities.flexibility',
    reads: ['content'],
    applies: (input) => input.registries.layers.length > 0,
    skipReason: 'no-layers',
    derive(input) {
        return stateSides(layerBoundary, { files: (p) => !isTestPath(p), hits: (view) => hitsOf(view, compiled(input)), severity: 'warn', granularity: 'file' }, input);
    },
};
