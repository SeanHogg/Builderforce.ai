/**
 * The code the surface is on: the root's file hierarchy (`buildCodeHierarchy`, traced once it is ready), the file or symbol
 * picked in it (kept per root, so another root on show has none) and the setter that picks one (traced with its groups).
 */
import { useEffect, useMemo, useState } from 'react';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { KnowledgeGraphLabels } from '../labels';
import type { RenderTrace } from '../renderTrace';
import { buildCodeHierarchy, type HierarchyView } from './codeHierarchy';
import { fileRefOf } from './stations';

export function useCodeLocation(graph: KnowledgeGraph, real: KnowledgeGraph | null | undefined, rootTitle: string, layers: KnowledgeGraphLabels['surface']['layers'], hierarchy: HierarchyView, trace: RenderTrace) {
    const [location, setLocation] = useState<{ root: string; ref: string } | null>(null);
    const codeFiles = useMemo(() => buildCodeHierarchy(graph, rootTitle, layers), [graph, rootTitle, layers]);
    const codeRef = location?.root === graph.scope.rootId ? location.ref : null;
    useEffect(() => {
        if (!real) return;
        const areas = new Set<string>();
        let sourceFiles = 0;
        for (const file of codeFiles.values()) {
            if (file.isCode) sourceFiles += 1;
            for (const group of file.architecture) if (group.id.startsWith('area:')) areas.add(group.id);
        }
        trace('code hierarchy ready', `root=${real.scope.rootId} files=${codeFiles.size}/${real.stats.sources} sourceFiles=${sourceFiles} otherFiles=${codeFiles.size - sourceFiles} areaGroups=${areas.size} source=${real.stats.truncated && real.outline ? 'graph outline' : 'graph nodes'}`);
    }, [real, codeFiles, trace]);
    const selectCode = (ref: string | null) => {
        const file = ref ? codeFiles.get(fileRefOf(ref)) : undefined;
        if (file) trace('code selected', `view=${hierarchy} file=${file.path} groups=${file.architecture.map((group) => group.name).join(' > ')}`);
        setLocation(ref ? { root: graph.scope.rootId, ref } : null);
    };
    return { codeFiles, codeRef, selectCode };
}
