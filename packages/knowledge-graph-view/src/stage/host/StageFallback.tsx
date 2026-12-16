/**
 * What the stage host shows when the stage cannot draw (no WebGL, a lost context, a render or compute failure): the host's
 * DOM camera under the diagram picker, so the diagrams still open from the List.
 */

import { useEffect, useMemo, useState } from 'react';
import { recordsForCode, targetForMark } from '../overlay/CodeDock';
import type { DiagramId } from '../../surface/diagrams/catalog';
import { fileRefOf } from '../../surface/stations';
import { ScaleFoot } from '../../surface/ScaleFoot';
import { DiagramPicker } from './DiagramPicker';
import type { StageHostProps } from './StageHost';

export function StageFallback({ fallback: Fallback, ...p }: StageHostProps) {
    const [diagram, setDiagram] = useState<DiagramId | null>(null);
    const { graph, surface } = p;
    const frame = surface.drill.stack.at(-1);
    const scope = p.codeRef ?? (frame?.level !== 'package' ? frame?.ref : undefined) ?? p.selected ?? surface.station?.refs[0] ?? null;
    const symbols = surface.drill.symbols;
    const load = surface.drill.loadFileSymbols;
    useEffect(() => {
        if (diagram && scope) load?.(fileRefOf(scope));
    }, [diagram, scope, load]);
    const records = useMemo(() => diagram ? recordsForCode(graph, { symbols }) : [], [diagram, graph, symbols]);
    return <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {p.tools}
        <DiagramPicker active={diagram} onPick={setDiagram} graph={graph} records={records} scope={scope}
            stations={surface.stations.stations} labels={p.labels} onCamera={p.onCamera} cameras={p.cameras} readSource={surface.readSource} agentRuns={p.agentRuns}
            onLoadSymbols={load} onOpen={(ref) => {
                const target = targetForMark(ref, ref, records);
                if (target) p.onOpenSource?.({ path: target.path, startLine: target.startLine, endLine: target.startLine });
            }} />
        {!diagram && <div style={{ flex: 1, minHeight: 0, overflow: 'auto', position: 'relative' }}>
            <Fallback {...p} /><ScaleFoot>{p.scale}</ScaleFoot>{p.notice}
        </div>}
        {p.journey}
    </div>;
}
