/** The zoom rail at the world's right edge (mockup 617-625): compass, −, the flat-to-3D track, +, reset, Flat / 3D, ?. Presentation only. */
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from './agentWorldTypes';
import type { NavAction, RigChrome } from './worldGraph';

export interface WorldNavRailProps {
    copy: AgentWorldCopy;
    rig: RigChrome | null;
    flat: boolean | undefined;
    onFlat: ((flat: boolean) => void) | undefined;
    onHelp: () => void;
}

export function WorldNavRail({ copy, rig, flat, onFlat, onHelp }: WorldNavRailProps) {
    const act = (action: NavAction) => rig?.nav(action);
    const depth = rig ? rig.depth : flat ? 0 : 1;
    return (
        <div className="hud ds-toolbar aw-zoomrail" role="toolbar" aria-orientation="vertical" aria-label={copy.navGroup} data-testid="agent-world-zoomrail">
            <button className="ds-btn icon" type="button" data-nav="north" disabled={!rig} title={copy.navNorth} aria-label={copy.navNorth} onClick={() => act('north')}>
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${-(rig?.heading ?? 0)}deg)` }}>
                    <path d="M12 2l4 10H8z" fill="var(--bf-danger)" /><path d="M12 22l-4-10h8z" fill="var(--bf-text-muted)" />
                </svg>
            </button>
            <button className="ds-btn icon" type="button" data-nav="out" disabled={!rig} title={copy.navOut} aria-label={copy.navOut} onClick={() => act('out')}><Icon name="minus" size={16} /></button>
            <div className="aw-zoomrail__track" title={copy.navTrack} aria-hidden="true"><div className="aw-zoomrail__knob" style={{ top: `${depth * 100}%` }} /></div>
            <button className="ds-btn icon" type="button" data-nav="in" disabled={!rig} title={copy.navIn} aria-label={copy.navIn} onClick={() => act('in')}><Icon name="plus" size={16} /></button>
            <button className="ds-btn icon aw-fitbtn" type="button" data-nav="reset" disabled={!rig} title={copy.navReset} aria-label={copy.navReset} onClick={() => act('reset')}><Icon name="fit-view" size={16} /></button>
            <button className="ds-btn icon" type="button" data-nav="flat" disabled={!onFlat} aria-pressed={!!flat} title={flat ? copy.nav3d : copy.navFlat} onClick={() => onFlat?.(!flat)}>{flat ? copy.nav3d : copy.navFlat}</button>
            <button className="ds-btn icon" type="button" data-nav="help" title={copy.navHelp} aria-label={copy.navHelp} onClick={onHelp}>?</button>
        </div>
    );
}
