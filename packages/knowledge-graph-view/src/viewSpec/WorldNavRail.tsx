/**
 * The control column at the world's top right (mockup 252-257, 617-625): compass, −, the zoom track, +, fit, Flat / 3D, ?.
 * It renders before the stage publishes, its controls disabled, so it never vanishes. The track flies the rig to the point's
 * distance when the stage publishes `track` (the world camera model), else steps it through its nav; the knob shows the
 * zoom the stage publishes.
 */
import type { KeyboardEvent, PointerEvent } from 'react';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { fillTemplate } from '../template';
import type { AgentWorldCopy } from './agentWorldTypes';
import type { NavAction, RigChrome } from './worldGraph';
import { useWorldHeading } from './worldHeading';

/** How many zoom steps the track spans from its top (farthest) to its bottom (nearest). */
export const TRACK_STEPS = 8;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** The knob's level, 0 (top: the flat map) to 1 (bottom: 3D); undefined until the stage publishes its rig. */
export const zoomLevelOf = (rig: RigChrome | null): number | undefined => (rig ? clamp01(rig.zoom ?? rig.depth) : undefined);

/** The signed number of zoom steps from `level` to `target` (both 0..1): positive zooms in, negative zooms out. */
export function zoomTrackSteps(target: number, level: number): number {
    return Math.round((clamp01(target) - clamp01(level)) * TRACK_STEPS);
}

/** The keys the track answers, as a target level; the knob follows the arrow (down is nearer, as on the track). */
const KEY_TARGETS: Readonly<Record<string, (level: number) => number>> = {
    ArrowDown: level => level + 1 / TRACK_STEPS, ArrowRight: level => level + 1 / TRACK_STEPS, PageDown: level => level + 2 / TRACK_STEPS,
    ArrowUp: level => level - 1 / TRACK_STEPS, ArrowLeft: level => level - 1 / TRACK_STEPS, PageUp: level => level - 2 / TRACK_STEPS,
    Home: () => 0, End: () => 1,
};

export interface WorldNavRailProps {
    copy: AgentWorldCopy;
    rig: RigChrome | null;
    flat: boolean | undefined;
    onFlat: ((flat: boolean) => void) | undefined;
    /** Opens the coach; undefined before the world draws (the ? stays, disabled). */
    onHelp: (() => void) | undefined;
    /** The page's full screen. Absent ⇒ the host has none of its own (the editor's window does it), and the column has no such control. */
    fullScreen?: WorldFullScreen | undefined;
}

export interface WorldFullScreen { on: boolean; toggle(): void }

/** The compass needle: the only part that follows the heading store while the camera turns (`worldHeading.ts`). */
function WorldCompass({ fallback }: { fallback: number }) {
    const heading = useWorldHeading(fallback);
    return (
        <svg className="aw-zoomrail__compass" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" data-heading={heading} style={{ transform: `rotate(${-heading}deg)` }}>
            <path d="M12 2l4 10H8z" fill="var(--bf-danger)" /><path d="M12 22l-4-10h8z" fill="var(--bf-text-muted)" />
        </svg>
    );
}

const navItem = (id: string, label: string, icon: IconBarItem['icon'], disabled: boolean): IconBarItem => ({ id, label, icon, disabled, data: { 'data-nav': id } });
/** A control that is its word, as the design's Flat and ? are: no icon says it better. */
const wordItem = (id: string, label: string, name: string, disabled: boolean): IconBarItem => ({ id, label, name, title: name, disabled, data: { 'data-nav': id } });

export function WorldNavRail({ copy, rig, flat, onFlat, onHelp, fullScreen }: WorldNavRailProps) {
    const pick = (id: string) => {
        if (id === 'fullscreen') fullScreen?.toggle();
        else if (id === 'flat') onFlat?.(!flat);
        else if (id === 'help') onHelp?.();
        else rig?.nav(id as NavAction);
    };
    const level = zoomLevelOf(rig);
    const zoomTo = (target: number) => {
        if (!rig || level === undefined) return;
        // The world model's track flies straight to the distance the point stands for (`worldTrackDistance`).
        if (rig.track) { rig.track(clamp01(target)); return; }
        const steps = zoomTrackSteps(target, level);
        for (let i = 0; i < Math.abs(steps); i += 1) rig.nav(steps > 0 ? 'in' : 'out');
    };
    const onTrackPointer = (event: PointerEvent<HTMLDivElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        if (box.height > 0) zoomTo((event.clientY - box.top) / box.height);
    };
    const onTrackKey = (event: KeyboardEvent<HTMLDivElement>) => {
        const target = KEY_TARGETS[event.key];
        if (!target || level === undefined) return;
        event.preventDefault();
        zoomTo(target(level));
    };
    const percent = level === undefined ? undefined : Math.round(level * 100);
    const pending = !rig;
    return (
        <div className="hud aw-zoomrail" role="group" aria-label={copy.navGroup} data-testid="agent-world-zoomrail"
            data-pending={pending || undefined} aria-busy={pending || undefined} title={pending ? copy.navPending : undefined}>
            <IconBar mode="actions" orientation="vertical" label={copy.navGroup} value={null} onPick={pick} items={[
                navItem('north', copy.navNorth, <WorldCompass fallback={rig?.heading ?? 0} />, pending), navItem('out', copy.navOut, 'minus', pending),
            ]} />
            <div className="aw-zoomrail__track" role="slider" tabIndex={rig ? 0 : -1} aria-orientation="vertical" aria-label={copy.navTrack} title={copy.navTrack}
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={percent === undefined ? copy.navPending : fillTemplate(copy.navZoomLevel, { n: percent })}
                aria-disabled={!rig || undefined} data-testid="agent-world-zoomtrack" onPointerDown={onTrackPointer} onKeyDown={onTrackKey}>
                <div className="aw-zoomrail__knob" style={{ top: `${(level ?? 0.5) * 100}%` }} />
            </div>
            {/* Flat / 3D names the view it goes to, so it is an action, not a pressed state beside a label that already swapped. */}
            <IconBar mode="actions" orientation="vertical" label={copy.navGroup} value={null} onPick={pick} items={[
                navItem('in', copy.navIn, 'plus', pending), navItem('reset', copy.navReset, 'fit-view', pending),
                wordItem('flat', flat ? copy.nav3d : copy.navFlat, flat ? copy.nav3d : copy.navFlat, !onFlat),
                ...(fullScreen ? [navItem('fullscreen', fullScreen.on ? copy.exitFullScreen : copy.fullScreen, fullScreen.on ? 'exit-fullscreen' : 'fullscreen', false)] : []),
                wordItem('help', '?', copy.navHelp, !onHelp),
            ]} />
        </div>
    );
}
