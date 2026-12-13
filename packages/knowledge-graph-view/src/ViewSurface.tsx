/**
 * The main surface of the view: the ONE renderer for the active camera. The cameras are a registry
 * (`surface/cameras.tsx`): every camera that names a placement is drawn by the ONE stage host (a lazy chunk: three.js),
 * mounted at the same place for all of them so a camera switch is a placement swap on the same marks (PRD 43 B1a); the
 * List is the DOM camera and the stage's no-WebGL fallback. This dispatcher names none of them.
 */

import { lazy, Suspense, type ReactNode } from 'react';
import { CAMERAS } from './surface/cameras';
import { LayingOut } from './surface/LayingOut';
import type { CameraDef, SceneProps } from './surface/registry';
import { ScaleFoot } from './surface/ScaleFoot';
import { SurfaceErrorBoundary } from './surface/SurfaceErrorBoundary';
import type { StageCodeProps, StageCompareProps, StageFallenProps, StageFlatProps } from './stage/host/StageHost';
import { useRenderTrace, type RenderTrace } from './renderTrace';

/**
 * The scene's props, plus what the stage host threads to its code pane (visibility, Simulate, Restructure), the open comparison, the 3D / Flat switch and
 * the scale sentence (`scale`, drawn by the stage under its Colour-by legend; a DOM camera draws none).
 */
export type ViewSurfaceProps = SceneProps & StageCodeProps & StageCompareProps & StageFlatProps & StageFallenProps & { scale?: ReactNode; tools?: ReactNode; journey?: ReactNode; notice?: ReactNode };

const loadStage = () => import('./stage/host/StageHost');
const StageHost = lazy(loadStage);

export function prefetchStage(trace: RenderTrace): void {
    void loadStage().catch((error: unknown) => {
        trace('stage prefetch failed', undefined, error instanceof Error ? error : new Error(String(error)));
    });
}

/** The DOM camera a stage camera falls back to (the List). */
const FALLBACK = CAMERAS.find((c) => c.fallback)!;

export function ViewSurface({ scale, ...p }: ViewSurfaceProps) {
    const camera: CameraDef = CAMERAS.find((c) => c.id === p.mode) ?? CAMERAS.find((c) => c.id === 'graph')!;
    // A camera that throws shows the boundary, never a blank host; another camera, root or drill level draws afresh.
    const { drill } = p.surface;
    const trace = useRenderTrace();
    const location = `${camera.id}\0${p.graph.scope.rootId}\0${drill.stack.map((f) => f.ref).join(' > ')}`;
    const loading = (
        <div style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {p.tools}
            <div style={{ flex: 1, minHeight: 0, position: 'relative' }}><LayingOut labels={p.labels} />{p.notice}</div>
            {p.journey}
        </div>
    );
    return (
        <SurfaceErrorBoundary labels={p.labels} resetKey={location} onBack={drill.canOut ? drill.out : undefined}
            onError={(error, info) => trace('camera failed', `${camera.id} ${p.graph.scope.rootId}${info.componentStack ?? ''}`, error)}>
            {camera.placement
                ? (
                    <Suspense fallback={loading}>
                        <StageHost {...p} camera={camera.placement} scale={scale} fallback={FALLBACK.component!} />
                    </Suspense>
                )
                : <><camera.component {...p} /><ScaleFoot>{scale}</ScaleFoot></>}
        </SurfaceErrorBoundary>
    );
}
