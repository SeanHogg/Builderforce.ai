/**
 * The toolbar over the scene (design prototype `#tools` + `#cmp`): ONE wrapping row on the panel background — the View segment (`CameraBar`), the
 * 3D | Flat pair, a spacer, then the questions segment with its More menu (`QuestionBar`) — and, under it, the compare bar (`time`, the commit scrubber)
 * only while "What changed?" is asked or a commit is picked. It lies over the top of the scene's box; the scene starts below the MEASURED toolbar
 * (`--kg-scene-top`). The scale sentence is the stage's (`StageHost`'s `scale`, under the Colour-by legend).
 *
 * `narrow` (a phone) stops floating: the same parts stack in flow ABOVE the scene.
 *
 * Pure presentation. Every datum comes in by prop; the pieces it composes are `CameraBar` and `QuestionBar`.
 */

import { useContext, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { WorldGraphContext } from '../viewSpec/worldGraph';
import { ChoiceMenu } from './ChoiceMenu';
import { colourChoices, colourTrigger, type ColourId } from './colourPresets';
import type { KnowledgeGraphLabels } from '../labels';
import type { LensDef } from '../lenses';
import { cssVar } from '../scene/themeColors';
import type { LensId, ViewMode } from '../types';
import { CameraBar } from './CameraBar';
import { CameraMenu, worldViewItems } from './CameraMenu';
import { CAMERAS } from './cameras';
import { HeightPicker } from './HeightPicker';
import { QuestionBar } from './QuestionBar';
import type { QuestionId } from './questions';
import type { CameraDef } from './registry';
import type { Station } from './stations';

export interface SceneOverlayProps {
    labels: KnowledgeGraphLabels;
    // The View group and its right-hand buttons.
    cameras: readonly CameraDef[];
    mode: ViewMode;
    onMode(mode: ViewMode): void;
    // The question row.
    stations: readonly Station[];
    question: QuestionId;
    onQuestion(id: QuestionId): void;
    /** The lenses available now: those without a question appear in the More menu. */
    lenses?: readonly LensDef[] | undefined;
    lens?: LensId | undefined;
    onLens?: ((id: LensId) => void) | undefined;
    /** `surface.family` / `surface.setFamily(null)`. */
    family?: string | null | undefined;
    onClearFamily?: (() => void) | undefined;
    /** A phone: stack in flow above the scene instead of floating over it. */
    narrow?: boolean | undefined;
    /** The compare bar (the commit scrubber) under the toolbar; absent ⇒ not shown. */
    time?: ReactNode;
    /** The ONE 3D / Flat switch (PRD 43 C4), shown beside the View group when `onFlat` is given. */
    flat?: boolean | undefined;
    onFlat?: ((flat: boolean) => void) | undefined;
    /** The world HUD's Colour choice (`colourOf` the bindings; null = a hand-made mix) and its setter; absent ⇒ no Colour menu. */
    colour?: ColourId | null | undefined;
    onColour?: ((id: ColourId) => void) | undefined;
}

/** The CSS variable the scene's top edge reads: the measured height of the controls block, set on the overlay's parent (the scene's box). */
export const SCENE_TOP_VAR = '--kg-scene-top';

/**
 * Publishes the controls block's height as `--kg-scene-top` on the overlay's parent, so the scene starts BELOW the
 * floating controls in every camera. A ResizeObserver keeps it right as the bars change (a chip is
 * added); where there is none, or the box has no height yet, the variable is left unset and the scene falls back to
 * its default. `on` false (a phone stacks the controls in flow) publishes nothing.
 */
function useSceneTop(root: RefObject<HTMLElement | null>, controls: RefObject<HTMLElement | null>, on: boolean) {
    useLayoutEffect(() => {
        const host = root.current?.parentElement, block = controls.current;
        if (!on || !host || !block) return undefined;
        const publish = () => {
            const h = Math.ceil(block.getBoundingClientRect().height);
            if (h > 0) host.style.setProperty(SCENE_TOP_VAR, `${h}px`); else host.style.removeProperty(SCENE_TOP_VAR);
        };
        publish();
        const watch = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(publish);
        watch?.observe(block);
        return () => { watch?.disconnect(); host.style.removeProperty(SCENE_TOP_VAR); };
    }, [root, controls, on]);
}

export function SceneOverlay(p: SceneOverlayProps) {
    const world = useContext(WorldGraphContext);
    const { labels } = p;
    const narrow = !!world || (p.narrow ?? false);
    const t = labels.surface.overlay;
    const rootRef = useRef<HTMLDivElement>(null);
    const controls = useRef<HTMLDivElement>(null);
    useSceneTop(rootRef, controls, !narrow);
    const root: CSSProperties = narrow
        ? { position: 'relative', display: 'grid', gap: 0 }
        : { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2, display: 'flex', flexDirection: 'column', pointerEvents: 'none', minHeight: 0 };

    const camera = <CameraBar labels={labels} cameras={p.cameras} mode={p.mode} onMode={p.onMode} flat={p.flat} onFlat={p.onFlat} />;
    const height = <HeightPicker labels={labels} mode={p.mode} flat={p.flat ?? false} />;
    const questions = (
        <QuestionBar
            labels={labels} stations={p.stations} question={p.question} onQuestion={p.onQuestion} lenses={p.lenses} lens={p.lens} onLens={p.onLens}
            family={p.family} onClearFamily={p.onClearFamily}
        />
    );

    if (world) {
        // The mockup splits the tools: the View group lives in the header's Views menu; Height and the questions sit in the world HUD.
        // A vertical menu of the same cameras (the rail owns Flat / 3D in the world): the registry once, in its order, with
        // Data listed disabled with why while the project has no schema files (`worldCameraRows`).
        const cameraRow = (
            <div role="group" aria-label={t.controls} data-testid="kg-scene-overlay" style={{ display: 'grid', minWidth: 0 }}>
                <CameraMenu items={worldViewItems(labels, CAMERAS, p.cameras)} current={p.mode} onPick={(id) => p.onMode(id as ViewMode)}
                    note={world.copy.viewDataNone} />
            </div>
        );
        // Colour (mockup 599, `COLOURS`): "Colour: {current} ▾" over None / Changes / Tests / Risk / Agent.
        const colour = p.onColour ? (
            <ChoiceMenu name="colour" label={world.copy.colourBy} heading={world.copy.colourBy} trigger={colourTrigger(labels, p.colour ?? null)}
                options={colourChoices(labels)} current={p.colour ?? null} onPick={p.onColour} />
        ) : null;
        const hudRow = (
            <div className="aw-hud-group" data-testid="kg-camera-row">{questions}{colour}{height}{p.time ? <div style={{ minWidth: 0 }}>{p.time}</div> : null}</div>
        );
        return (
            <>
                {world.views && createPortal(cameraRow, world.views)}
                {world.hud && createPortal(hudRow, world.hud)}
            </>
        );
    }

    return (
        <div ref={rootRef} role="group" aria-label={t.controls} data-testid="kg-scene-overlay" style={root}>
            {/* The controls block: what the scene must sit below. Its height is measured, never assumed. */}
            <div ref={controls} data-testid="kg-scene-controls" style={{ display: 'grid', gap: 0, minWidth: 0 }}>
            <div
                data-testid="kg-camera-row"
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '6px 10px', minWidth: 0, pointerEvents: 'auto', borderBottom: `1px solid ${cssVar('border')}`, background: cssVar('panel') }}
            >
                {camera}
                {height}
                <span aria-hidden="true" style={{ flex: 1 }} />
                {questions}
            </div>
            {p.time && <div style={{ pointerEvents: 'auto', minWidth: 0 }}>{p.time}</div>}
            </div>
        </div>
    );
}
