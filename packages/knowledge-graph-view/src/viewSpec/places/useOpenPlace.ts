/**
 * The open place as the shell's one left panel takes it, with the tab that may be in front of it (`usePanelFront`): what the panel
 * shows while the place is in front, the way the towns bring it forward or close it, its building on the ground, and how something
 * it covers is brought out again.
 */
import { useCallback } from 'react';
import type { ObjectViewModel } from '../agentWorldTypes';
import type { OpenTownPlace } from '../useWorldTowns';
import { usePanelFront, type PanelFront, type PanelFrontInputs } from '../usePanelFront';
import { townPlaceRowId } from '../worldTowns';
import { narrowViewport } from '../WorldViewsMenu';
import { usePlaceInFront } from './usePlaceInFront';
import type { WorldPlaceView } from './worldPlaceView';

export interface OpenPlaceInputs extends Omit<PanelFrontInputs, 'opened'> {
    place: WorldPlaceView | undefined;
    /** What else is open in the panel (`usePlaceInFront`). */
    others: readonly (string | false | undefined)[];
}

export interface OpenPlaceInPanel extends Pick<PanelFront, 'front' | 'drop' | 'ask'> {
    /** It is in front: what the panel's own close, Escape and width follow. Its body is drawn apart (`PlacePanel`). */
    view: ObjectViewModel | undefined;
    /** For the towns (`useWorldTowns`). */
    opened: OpenTownPlace | undefined;
    /** Its building's row, lit on the ground. */
    building: string | undefined;
    /** It takes the whole width now. */
    full: boolean;
    /** Puts what the place or a tab covers in front of them. */
    uncover(): void;
    /** So, and gives it the keyboard: it was asked for a second time. */
    focusCovered(): void;
    /**
     * Closes the place and `opened`, what else the panel has open, each by its own close, so its host is asked as when a person closes
     * it. `covering`: only what leaves no ground to point at, which is all of it on a narrow screen and else a place at full width.
     */
    close(opened: Pick<ObjectViewModel, 'onClose'> | null | undefined, covering?: boolean): void;
}

export function useOpenPlace({ place, others, ...panel }: OpenPlaceInputs): OpenPlaceInPanel {
    const { front, drop, ask, focusOpened } = usePanelFront({ ...panel, opened: [...others, place?.key] });
    const { shown, raise, lower } = usePlaceInFront(place?.key, others);
    const uncover = useCallback(() => { drop(); lower(); }, [drop, lower]);
    const focusCovered = useCallback(() => { lower(); focusOpened(); }, [lower, focusOpened]);
    const view = place && shown && !front ? { title: place.title, running: false, body: null, onClose: place.onClose } : undefined;
    return {
        front, drop, ask, view, uncover, focusCovered,
        opened: place && { place: place.place, raise: () => { drop(); raise(); }, close: place.onClose },
        building: place?.place === undefined ? undefined : townPlaceRowId(place.place),
        full: !!view && !!place?.full?.on,
        close: (opened, covering = false) => {
            const all = !covering || narrowViewport();
            if (all || place?.full?.on) place?.onClose();
            if (all) opened?.onClose();
        },
    };
}
