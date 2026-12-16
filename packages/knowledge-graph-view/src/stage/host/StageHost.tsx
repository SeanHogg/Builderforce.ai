/**
 * Hosts the shared stage across camera changes. The worker places the same marks for each
 * camera. The World placement also supplies the current building's elevator and rooms.
 * The graph, paint, selection, and drills come from useSurface and useStageWiring.
 * The left code dock shares the stage width on wide boxes and switches panes on narrow ones.
 */

import { useCallback, useContext, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { LayingOut } from '../../surface/LayingOut';
import type { SceneProps } from '../../surface/registry';
import type { CompareView } from '../../surface/compareModel';
import type { DiffKind } from '../../compute/compare';
import { useStageRenderer } from '../stageHooks';
import { useRegisterStage } from '../stageRegistry';
import { StageFallback } from './StageFallback';
import type { PlacementCamera } from '../types';
import { StageFactoryContext } from './StageFactoryContext';
import type { CodeFile, HierarchyView } from '../../surface/codeHierarchy';
import { SurfaceErrorBoundary } from '../../surface/SurfaceErrorBoundary';
import { useRenderTrace } from '../../renderTrace';
import { BOX, StageBody } from './StageBody';

/** What the host threads to the code pane (PRD 43 Part C): its visibility, and the actions another slice wires. */
export interface StageCodeProps {
    /** The pane is shown (`usePanelVisibility`'s `code` slot; default true). */
    codeShown?: boolean | undefined;
    onToggleCode?: (() => void) | undefined;
    /** Simulate / Restructure a symbol by ref; the lens row and the outline action are hidden while absent. */
    onSimulate?: ((ref: string) => void) | undefined;
    onRestructure?: ((ref: string) => void) | undefined;
    /** The restructure's file read is in flight: the card's Restructure is disabled meanwhile. */
    restructureLoading?: boolean | undefined;
    lines?: ReactNode;
    hierarchy?: HierarchyView | undefined;
    onHierarchy?: ((view: HierarchyView) => void) | undefined;
    codeFiles?: ReadonlyMap<string, CodeFile> | undefined;
    codeRef?: string | null | undefined;
    onCodeRef?: ((ref: string | null) => void) | undefined;
}

/** The open comparison, if any (PRD 43 C5): the side on show, what it lacks, how it differs. The graph the host hands in is already the union. */
export interface StageCompareProps {
    compare?: CompareView | null | undefined;
    /** What the open Changes sheet paints (`ChangesSurface.paint`): edited shapes by diff kind. It rides the comparison's diff seam; an open comparison's own diff wins. */
    changesPaint?: ReadonlyMap<string, DiffKind> | null | undefined;
}

/** The ONE 3D / Flat switch's state (PRD 43 C4), owned by the view: flat = tilt 0 on every camera. */
export interface StageFlatProps {
    flat?: boolean | undefined;
}

/** Told whether the stage fell back to the List (no WebGL, a lost context, a render or compute failure): nothing is painted then, so what reads paint must know. */
export interface StageFallenProps {
    onLayoutPending?: ((pending: boolean) => void) | undefined;
    onStageFallen?: ((fallen: boolean) => void) | undefined;
}

export interface StageHostProps extends SceneProps, StageCodeProps, StageCompareProps, StageFlatProps, StageFallenProps {
    /** The placement the active camera row names. */
    camera: PlacementCamera;
    /** The scale sentence (`ScaleLine`), drawn under the Colour-by legend at the bottom-left; the view's chrome hands it in. */
    scale?: ReactNode;
    tools?: ReactNode;
    journey?: ReactNode;
    notice?: ReactNode;
    /** The DOM camera shown when the stage cannot draw (no WebGL, a lost context). */
    fallback: ComponentType<SceneProps>;
}

export default function StageHost({ fallback: Fallback, onStageFallen, ...p }: StageHostProps) {
    // The World shell's empty lot never covers this host: not while its renderer is made, nor its List fallback.
    useRegisterStage(true);
    const factory = useContext(StageFactoryContext);
    const renderer = useStageRenderer(factory);
    const trace = useRenderTrace();
    const [failedAt, setFailedAt] = useState<string | null>(null);
    const location = `${p.graph.scope.rootId}|${p.camera}|${p.surface.drill.stack.map((f) => f.ref).join(' > ')}`;
    useEffect(() => { setFailedAt((failed) => failed === location ? failed : null); }, [location]);
    const onLost = useCallback(() => {
        trace('WebGL context recovery timed out', location, new Error('WebGL context unavailable'));
        setFailedAt(location);
    }, [trace, location]);
    const onRenderError = useCallback((error: Error) => { trace('frame failed', location, error); setFailedAt(location); }, [trace, location]);
    useEffect(() => {
        if (renderer === false) trace('webgl unavailable', location);
        else if (renderer) trace('renderer', `${location} renderer=${renderer.kind}`);
    }, [trace, renderer, location]);
    const fallback = <StageFallback key={p.graph.scope.rootId} {...p} fallback={Fallback} />;
    const fallen = renderer === false || failedAt === location;
    useEffect(() => {
        onStageFallen?.(fallen);
        return () => onStageFallen?.(false);
    }, [onStageFallen, fallen]);
    if (fallen) return fallback;
    if (!renderer) return <div style={{ ...BOX, display: 'flex', flexDirection: 'column' }} data-stage-host>
        {p.tools}<div style={{ flex: 1, minHeight: 0, position: 'relative' }}><LayingOut labels={p.labels} />{p.notice}</div>{p.journey}
    </div>;
    return (
        <SurfaceErrorBoundary labels={p.labels} resetKey={location} fallback={fallback}
            onError={(error, info) => { trace('stage failed', `${location}${info.componentStack ?? ''}`, error); setFailedAt(location); }}>
            <StageBody {...p} renderer={renderer} onLost={onLost} onRenderError={onRenderError} onComputeError={() => setFailedAt(location)} />
        </SurfaceErrorBoundary>
    );
}

