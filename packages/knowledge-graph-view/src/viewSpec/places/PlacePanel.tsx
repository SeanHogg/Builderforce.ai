/**
 * An open place in the World's left panel: the way back to its town, how wide it stands, Close, its name, and the host's page under
 * it. Behind another panel it is hidden and not removed, so what a person was doing in it is there when that panel is closed.
 */
import { useEffect, useRef } from 'react';
import { Icon } from '@builderforce/design-system/react';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { WorldPlaceView } from './worldPlaceView';
import './placePanel.css';

export interface PlacePanelProps {
    copy: AgentWorldCopy;
    view: WorldPlaceView;
    /** It is in front. */
    shown: boolean;
    /** Where Back goes, by name: the town, or the World. */
    backTo: string;
    onBack(): void;
}

export function PlacePanel({ copy, view: { key, title, icon, note, actions, pageSlot, full, onClose }, shown, backTo, onBack }: PlacePanelProps) {
    const heading = useRef<HTMLHeadingElement>(null);
    const was = useRef<string>(undefined);
    useEffect(() => {
        if (!shown) return;
        const opened = was.current !== key;
        was.current = key;
        // One that comes back from behind another panel takes the keyboard only where that panel left it nowhere.
        if (opened || document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
    }, [key, shown]);
    const back = fillTemplate(copy.placeBack, { name: backTo }), width = full && (full.on ? copy.placeNarrower : copy.placeWider);
    return (
        <section className="aw-place" hidden={!shown} aria-label={title} data-testid="agent-world-place">
            <div className="aw-place__bar">
                <button type="button" className="aw-place__btn" aria-label={back} title={back} data-testid="agent-world-place-back" onClick={onBack}>
                    <Icon name="chevron-left" size={14} /><span>{backTo}</span>
                </button>
                <span className="aw-spacer" />
                {full ? <button type="button" className="aw-place__btn aw-place__width" aria-label={width} title={width} aria-pressed={full.on} data-testid="agent-world-place-width" onClick={full.toggle}>
                    <Icon name={full.on ? 'exit-fullscreen' : 'fullscreen'} size={14} />
                </button> : null}
                <button type="button" className="aw-place__btn" aria-label={copy.close} title={copy.close} data-testid="agent-world-place-close" onClick={onClose}>
                    <Icon name="close" size={14} />
                </button>
            </div>
            <header className="aw-place__head">
                {icon ? <span className="aw-place__icon"><Icon source={icon} size={18} /></span> : null}
                <div className="aw-place__name"><h2 ref={heading} tabIndex={-1}>{title}</h2>{note ? <small>{note}</small> : null}</div>
                {actions ? <div className="aw-place__actions">{actions}</div> : null}
            </header>
            <div ref={pageSlot} className="aw-place__page" data-testid="agent-world-place-page" />
        </section>
    );
}
