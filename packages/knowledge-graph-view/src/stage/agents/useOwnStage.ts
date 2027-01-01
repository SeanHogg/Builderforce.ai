/**
 * A `Stage` the shell mounts itself, with no knowledge view round it (the empty lot, the inside of an object): its renderer, its
 * size and colours, and its rig, published with its own Flat / 3D switch so the shell's ONE rail drives it.
 */
import { useCallback, useContext, useRef, useState } from 'react';
import { prefersReducedMotion, useContainerSize } from '../../environment';
import { useThemeColors } from '../../scene/themeColors';
import type { RigChrome } from '../../viewSpec/worldGraph';
import { StageFactoryContext } from '../host/StageFactoryContext';
import { createNoopStage } from '../renderer';
import { useStageRenderer } from '../stageHooks';

export function useOwnStage(publishTo: ((chrome: RigChrome | null) => void) | null) {
    const [flat, setFlat] = useState(false);
    const factory = useContext(StageFactoryContext);
    // The stage hosts' ONE renderer lifecycle: made in an effect and disposed by that effect's cleanup, so a remount
    // (StrictMode, a re-shown lot) never draws with a renderer its own cleanup disposed. A host without WebGL gets the no-op stage.
    const renderer = useStageRenderer(() => factory() ?? createNoopStage());
    const box = useRef<HTMLDivElement>(null);
    const [themed, setThemed] = useState<HTMLDivElement | null>(null);
    const size = useContainerSize(box);
    const colors = useThemeColors(themed);
    const noWebgl = !renderer || renderer.kind !== 'webgl';
    const publish = useCallback((chrome: RigChrome | null) => publishTo?.(chrome && { ...chrome, flat, setFlat, ...(noWebgl ? { noWebgl } : {}) }), [publishTo, flat, noWebgl]);
    return {
        /** The element the stage fills, and the one its colours are read from. */
        box, setThemed,
        renderer, publish: publishTo ? publish : null,
        view: { flat, colors, width: size.width, height: size.height, reducedMotion: prefersReducedMotion() },
    };
}
