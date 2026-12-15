/**
 * Object mode (mockup 676-682): what you opened, in the left panel, wide, over the still-visible world. Its header carries the ONE
 * Play/Stop and Publish; nothing else does. The panel only calls the host's handlers — the host authorizes and runs them.
 */
import { useEffect, useState } from 'react';
import { Icon, type IconName } from '@builderforce/design-system/react';
import { fillTemplate } from '../template';
import { DEVICES, type AgentWorldCopy, type Device, type ObjectViewModel } from './agentWorldTypes';

const DEVICE_UI: Record<Device, { icon: IconName; labelKey: keyof AgentWorldCopy }> = {
    desktop: { icon: 'viewport-desktop', labelKey: 'deviceDesktop' },
    tablet: { icon: 'viewport-tablet', labelKey: 'deviceTablet' },
    phone: { icon: 'viewport-mobile', labelKey: 'devicePhone' },
};

/** Only http(s) addresses open in a new tab: a `javascript:` or `data:` address never reaches `window.open`. */
export function safeHttpUrl(url: string | undefined): string | null {
    if (!url) return null;
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
    } catch {
        // error-logging: an unparsable address is simply not openable; the button stays disabled
        return null;
    }
}

type Foot = 'problems' | 'terminal' | null;

export function ObjectPanel({ copy, view }: { copy: AgentWorldCopy; view: ObjectViewModel }) {
    const [device, setDevice] = useState<Device>('desktop');
    const [editing, setEditing] = useState(false);
    const [full, setFull] = useState(false);
    const [foot, setFoot] = useState<Foot>(null);
    const href = safeHttpUrl(view.url);
    // Esc leaves full screen first (before the shell's Walk / focus handling).
    useEffect(() => {
        if (!full) return undefined;
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); setFull(false); } };
        window.addEventListener('keydown', key, true);
        return () => window.removeEventListener('keydown', key, true);
    }, [full]);
    const run = view.running
        ? <button type="button" className="ds-btn sm" data-testid="agent-world-object-run" disabled={!view.onStop} onClick={view.onStop}><Icon name="stop" size={14} />{copy.stop}</button>
        : <button type="button" className="ds-btn sm primary" data-testid="agent-world-object-run" disabled={!view.onRun} onClick={view.onRun}><Icon name="play" size={14} />{copy.play}</button>;
    const publish = <button type="button" className="ds-btn sm" disabled={!view.onPublish} onClick={view.onPublish}><Icon name="publish-canvas" size={14} />{copy.publish}</button>;
    const newTab = <button type="button" className="ds-btn sm icon" data-testid="agent-world-object-newtab" disabled={!href} aria-label={copy.openNewTab} title={copy.openNewTab}
        onClick={() => { if (href) window.open(href, '_blank', 'noopener,noreferrer'); }}><Icon name="external-link" size={14} /></button>;
    const devices = <div className="ds-tabs aw-devices" role="group" aria-label={copy.device}>{DEVICES.map(d =>
        <button key={d} type="button" className="ds-tab" aria-pressed={device === d} aria-label={copy[DEVICE_UI[d].labelKey]} title={copy[DEVICE_UI[d].labelKey]} onClick={() => setDevice(d)}>
            <Icon name={DEVICE_UI[d].icon} size={14} /></button>)}</div>;
    const address = <span className="aw-address" title={copy.address}><span className="ds-chip">{copy.live}</span><span className="mono">{view.url ?? ''}</span>{view.updated ? <small>{view.updated}</small> : null}</span>;
    const body = <div className="aw-obody" data-device={device}>{view.body}</div>;
    if (full) return (
        <div className="aw-objfull" role="dialog" aria-label={view.title} data-testid="agent-world-object-full">
            <div className="aw-obar">{address}{newTab}{devices}{run}{publish}
                <button type="button" className="ds-btn sm icon" aria-label={copy.exitFullScreen} title={copy.exitFullScreen} onClick={() => setFull(false)}><Icon name="close" size={14} /></button></div>
            {body}
        </div>
    );
    return (
        <section className="aw-object" aria-label={copy.object} data-testid="agent-world-object">
            <div className="aw-ohead">
                <b>{view.title}</b>{run}{publish}<span className="aw-spacer" />
                <button type="button" className="ds-btn sm icon" aria-label={copy.close} title={copy.close} onClick={view.onClose}><Icon name="close" size={14} /></button>
            </div>
            <div className="aw-obar">
                {address}{newTab}{devices}
                <button type="button" className="ds-btn sm" aria-pressed={editing} disabled={!view.onSelectToEdit} onClick={() => { setEditing(!editing); view.onSelectToEdit?.(!editing); }}>
                    <Icon name="cursor" size={14} />{copy.selectToEdit}</button>
                <button type="button" className="ds-btn sm icon" data-testid="agent-world-object-fullscreen" aria-label={copy.fullScreen} title={copy.fullScreen} onClick={() => setFull(true)}><Icon name="fullscreen" size={14} /></button>
            </div>
            {body}
            <div className="aw-ofoot">
                {foot === 'problems' ? <div className="aw-ofdrawer">{view.problems}</div> : foot === 'terminal' ? <div className="aw-ofdrawer">{view.terminal}</div> : null}
                <div className="aw-ofbar">
                    <button type="button" className="ds-btn sm" aria-pressed={foot === 'problems'} disabled={!view.problems} onClick={() => setFoot(foot === 'problems' ? null : 'problems')}>
                        <Icon name="alert" size={14} />{fillTemplate(copy.problems, { n: view.problemCount ?? 0 })}</button>
                    <button type="button" className="ds-btn sm" aria-pressed={foot === 'terminal'} disabled={!view.terminal} onClick={() => setFoot(foot === 'terminal' ? null : 'terminal')}>
                        <Icon name="console-reading" size={14} />{copy.terminal}</button>
                </div>
            </div>
        </section>
    );
}
