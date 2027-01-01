/** What a person is looking at inside an object, and the ways it changes. */
import type { InteriorFrame } from './interiorLevel';

export const INTERIOR_TABS = ['parts', 'flow', 'checks'] as const;
export type InteriorTab = (typeof INTERIOR_TABS)[number];

export interface InteriorState {
    /** Outermost first; empty ⇒ not inside anything. */
    frames: readonly InteriorFrame[];
    tab: InteriorTab;
    chosen: string | null;
    /** The step of the flow being looked at. */
    step: number | null;
    playing: boolean;
    /** The host's own panel (an editor opened from a part) shows over this one until it is closed. */
    yielded: boolean;
}

export const OUTSIDE: InteriorState = { frames: [], tab: 'parts', chosen: null, step: null, playing: false, yielded: false };

export type InteriorAction =
    /** `from`: how many of the frames are still there (an object can be deleted while a person is inside it). */
    | { type: 'enter'; from: number; frame: InteriorFrame }
    | { type: 'climb'; frames: number }
    | { type: 'tab'; tab: InteriorTab }
    | { type: 'choose'; partId: string | null }
    /** Opens a part's details where it stands: on the Parts tab, in the level that holds it. */
    | { type: 'reveal'; from: number; partId: string; holders: readonly string[] }
    | { type: 'step'; step: number | null; partId: string | null }
    | { type: 'play'; on: boolean }
    | { type: 'yield'; on: boolean };

const samePath = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, index) => id === b[index]);
const sameFrame = (a: InteriorFrame, b: InteriorFrame): boolean => a.placeId === b.placeId && samePath(a.path, b.path);

const arrived =(state: InteriorState, frames: readonly InteriorFrame[]): InteriorState =>
    ({ ...OUTSIDE, frames, tab: frames.length ? state.tab : 'parts' });

export function interiorReducer(state: InteriorState, action: InteriorAction): InteriorState {
    switch (action.type) {
        case 'enter': {
            const frames = state.frames.slice(0, action.from);
            // Two objects can each be a part of the other: going into one already passed through goes back to it.
            const at = frames.findIndex((frame) => sameFrame(frame, action.frame));
            return arrived({ ...state, tab: 'parts' }, at >= 0 ? frames.slice(0, at + 1) : [...frames, action.frame]);
        }
        case 'climb': return action.frames >= state.frames.length ? state : arrived(state, state.frames.slice(0, action.frames));
        case 'tab': return { ...state, tab: action.tab, chosen: null, step: null, playing: false };
        case 'choose': return { ...state, chosen: action.partId };
        case 'reveal': {
            const frames = state.frames.slice(0, action.from);
            const here = frames.at(-1);
            if (!here) return state;
            const placed = samePath(here.path, action.holders);
            // Back to the object itself, then through each part that holds the one asked for.
            const base = placed ? frames : frames.slice(0, frames.findIndex((frame) => frame.placeId === here.placeId) + 1);
            const steps = placed ? [] : action.holders.map((_, index) => ({ placeId: here.placeId, path: action.holders.slice(0, index + 1) }));
            return { ...arrived(state, [...base, ...steps]), tab: 'parts', chosen: action.partId };
        }
        case 'step': return { ...state, step: action.step, chosen: action.partId, playing: state.playing && action.step !== null };
        case 'play': return { ...state, playing: action.on };
        case 'yield': return state.yielded === action.on ? state : { ...state, yielded: action.on };
    }
}
