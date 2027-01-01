/**
 * Object mode (mockup 3403-3433): what you opened, in the left panel, wide, over the still-visible world. Its header carries the
 * title and kind tag, the readings, the ONE Play/Stop and Publish, Full screen and the X; the bar under it the address (with its
 * state), Open in a new tab, the device toggle and Select to edit — or the host's own address row; the foot the host's items,
 * Problems (n), Terminal and the note that the world stays live. The page is a node, or a host slot the host lays its kept-alive
 * element over (`ObjectViewModel.bodySlot`). The panel only calls the host's handlers — the host authorizes and runs them.
 */
import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '@builderforce/design-system/react';
import { fillTemplate } from '../template';
import type { AgentWorldCopy } from './agentWorldTypes';
import { DEVICES, type Device, type ObjectReadings, type ObjectViewModel } from './objectViewModel';
import { useObjectFullScreen } from './useObjectFullScreen';
import './objectPanel.css';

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

export type ObjectRunState = 'live' | 'starting' | 'stopped' | 'saved';

/** What the address bar says (mockup 3410): Saved for an object that does not run, else Live / Starting / Stopped. */
export function objectRunState(view: Pick<ObjectViewModel, 'running' | 'starting' | 'runnable' | 'onRun' | 'onStop'>): ObjectRunState {
    const runnable = view.runnable ?? Boolean(view.onRun || view.onStop || view.running);
    if (!runnable) return 'saved';
    if (view.running) return 'live';
    return view.starting ? 'starting' : 'stopped';
}

const STATE_LABEL: Record<ObjectRunState, keyof AgentWorldCopy> = { live: 'live', starting: 'addressStarting', stopped: 'addressStopped', saved: 'addressSaved' };

type Foot = 'problems' | 'terminal' | null;

function RunButton({ copy, view, state }: { copy: AgentWorldCopy; view: ObjectViewModel; state: ObjectRunState }) {
    if (state === 'saved') return null;
    if (state === 'live') return <button type="button" className="ds-btn sm aw-runb" data-live="" data-testid="agent-world-object-run" disabled={!view.onStop} onClick={view.onStop}>
        <Icon name="stop" size={14} /><span>{copy.stop}</span></button>;
    const starting = state === 'starting';
    return <button type="button" className="ds-btn sm primary aw-runb" data-testid="agent-world-object-run" disabled={starting || !view.onRun} onClick={view.onRun}>
        <Icon name="play" size={14} /><span>{starting ? copy.startingVeil : copy.play}</span></button>;
}

function Address({ copy, view, state }: { copy: AgentWorldCopy; view: ObjectViewModel; state: ObjectRunState }) {
    return <span className="aw-address" title={copy.address} data-state={state} data-testid="agent-world-object-address">
        <span className="aw-addr-dot" data-hollow={state === 'starting' || state === 'stopped' || undefined} aria-hidden="true" />
        <b>{copy[STATE_LABEL[state]]}</b>
        {view.url ? <span className="mono">{view.url}</span> : null}
        {view.updated ? <small>{view.updated}</small> : null}
    </span>;
}

/** The readings (Preview · Code): one small switch in the header. */
function Readings({ copy, readings }: { copy: AgentWorldCopy; readings: ObjectReadings }) {
    return <div className="ds-tabs aw-readings" role="group" aria-label={copy.readings} data-testid="agent-world-object-readings">{readings.tabs.map(tab =>
        <button key={tab.id} type="button" className="ds-tab" aria-pressed={tab.id === readings.active} onClick={() => readings.onChange(tab.id)}>{tab.label}</button>)}</div>;
}

/**
 * The page, in its device frame; a runnable object that is not live is veiled, and Select to edit says what to do next. A host
 * slot is an empty frame the host's kept-alive page is laid over: the host's page reports its own state, so it is never veiled.
 */
function Body({ copy, view, state, device, editing }: { copy: AgentWorldCopy; view: ObjectViewModel; state: ObjectRunState; device: Device; editing: boolean }) {
    if (view.bodySlot) return <div className="aw-obody" ref={view.bodySlot} data-host-slot="" data-device={device} data-testid="agent-world-object-slot" />;
    const veiled = state === 'starting' || state === 'stopped';
    return <>
        <div className="aw-obody" data-device={device} data-selecting={editing || undefined}>
            {view.body}
            {veiled ? <div className="aw-oveil" role="status" data-testid="agent-world-object-veil">
                <b>{state === 'starting' ? copy.startingVeil : copy.notRunning}</b>
                {state === 'stopped' ? <span>{copy.notRunningHint}</span> : null}
            </div> : null}
        </div>
        {editing ? <div className="aw-selchip" data-testid="agent-world-object-selchip">
            <span>{view.selection ? `${view.selection} · ${copy.selectChip}` : copy.selectChip}</span>
            <button type="button" className="ds-btn sm" disabled={!view.onOpenInEditor} onClick={view.onOpenInEditor}>{copy.openInEditor}</button>
        </div> : null}
    </>;
}

export function ObjectPanel({ copy, view }: { copy: AgentWorldCopy; view: ObjectViewModel }) {
    const [device, setDevice] = useState<Device>('desktop');
    const [editing, setEditing] = useState(false);
    const { full, open: openFull, close: closeFull, dialog, trigger } = useObjectFullScreen();
    const [foot, setFoot] = useState<Foot>(null);
    const href = safeHttpUrl(view.url);
    const state = objectRunState(view);
    const run = <RunButton copy={copy} view={view} state={state} />;
    // Only what this object can do is drawn (mockup 3404-3424): no Publish, Select to edit or foot tab the host cannot run.
    const publish = view.onPublish && <button type="button" className="ds-btn sm" data-testid="agent-world-object-publish" aria-pressed={view.publishActive}
        onClick={view.onPublish}><Icon name="publish-canvas" size={14} /><span>{copy.publish}</span></button>;
    const newTab = <button type="button" className="ds-btn sm icon" data-testid="agent-world-object-newtab" disabled={!href} aria-label={copy.openNewTab}
        title={href ? copy.openNewTab : copy.openNewTabUnavailable}
        onClick={() => { if (href) window.open(href, '_blank', 'noopener,noreferrer'); }}><Icon name="external-link" size={14} /></button>;
    const devices = <div className="ds-tabs aw-devices" role="group" aria-label={copy.device}>{DEVICES.map(d =>
        <button key={d} type="button" className="ds-tab" aria-pressed={device === d} aria-label={copy[DEVICE_UI[d].labelKey]} title={copy[DEVICE_UI[d].labelKey]} onClick={() => setDevice(d)}>
            <Icon name={DEVICE_UI[d].icon} size={14} /></button>)}</div>;
    // The address row: the host's own when it has one (it carries its address, size and Open), else the panel's. A host-slot
    // page is sized by its host, so the panel's device switch is not drawn over it (a Code reading must not shrink to a phone).
    const status = view.status != null ? <span className="aw-ostatus" data-testid="agent-world-object-status">{view.status}</span> : null;
    // A host surface that is not a page (`chromeless`) has no address, device switch or foot: its bar is only the host's own
    // controls and status (a slim bar, drawn only when there are some).
    const bar = view.chromeless ? <>{view.toolbar}{status}</> : <>{view.toolbar ?? <><Address copy={copy} view={view} state={state} />{newTab}{view.bodySlot ? null : devices}</>}{status}</>;
    const showBar = !view.chromeless || view.toolbar != null || status != null;
    const body = <Body copy={copy} view={view} state={state} device={device} editing={editing} />;
    // Full screen is portalled to <body>: drawn inside the World panel, an ancestor's stacking context kept it under the site
    // header (and its exit X out of reach). React events still bubble through the portal to this component; the host's CSS
    // variables do not reach it, so `themeClass` carries them.
    if (full && typeof document !== 'undefined') return createPortal(
        <div className={view.themeClass ? `aw-objfull ${view.themeClass}` : 'aw-objfull'} role="dialog" aria-modal="true" aria-label={view.title} tabIndex={-1} ref={dialog} data-testid="agent-world-object-full">
            <div className="aw-obar"><span className="aw-otitle"><ObjectTitle copy={copy} title={view.title} onRename={view.onRename} /></span>{bar}{run}{publish}
                <button type="button" className="ds-btn sm icon" aria-label={copy.exitFullScreen} title={copy.exitFullScreen} onClick={closeFull}><Icon name="close" size={14} /></button></div>
            {body}
        </div>,
        document.body,
    );
    return (
        <section className="aw-object" aria-label={copy.object} data-testid="agent-world-object">
            <div className="aw-ohead">
                <span className="aw-otitle"><ObjectTitle copy={copy} title={view.title} onRename={view.onRename} />{view.kind ? <span className="ds-chip tag" data-testid="agent-world-object-kind">{view.kind}</span> : null}</span>
                {view.readings ? <Readings copy={copy} readings={view.readings} /> : null}
                {run}{publish}
                {view.onEnter && <button type="button" className="ds-btn sm" data-testid="agent-world-object-enter" onClick={view.onEnter}><Icon name="enter" size={14} /><span>{copy.actEnter}</span></button>}
                <button type="button" className="ds-btn sm icon" data-testid="agent-world-object-fullscreen" ref={trigger} aria-label={copy.fullScreen} title={copy.fullScreen} onClick={openFull}><Icon name="fullscreen" size={14} /></button>
                <button type="button" className="ds-btn sm icon" data-testid="agent-world-object-close" aria-label={copy.close} title={copy.close} onClick={view.onClose}><Icon name="close" size={14} /></button>
            </div>
            {showBar && <div className="aw-obar" data-testid="agent-world-object-bar" data-slim={view.chromeless || undefined}>
                {bar}
                {view.onSelectToEdit && <button type="button" className="ds-btn sm" aria-pressed={editing} onClick={() => { setEditing(!editing); view.onSelectToEdit?.(!editing); }}>
                    <Icon name="cursor" size={14} /><span>{copy.selectToEdit}</span></button>}
            </div>}
            {body}
            {view.chromeless ? null : <ObjectFoot copy={copy} view={view} foot={foot} setFoot={setFoot} />}
        </section>
    );
}

/** The longest title the rename field takes. */
const TITLE_MAX = 120;

/** The object's title: plain, or, where the host can rename it, a button (a pencil on hover) that becomes a field with a Save
 *  check. Enter, Save or a click outside keeps; Esc reverts. */
function ObjectTitle({ copy, title, onRename }: { copy: AgentWorldCopy; title: string; onRename: ObjectViewModel['onRename'] }) {
    const [draft, setDraft] = useState<string | null>(null);
    const settled = useRef(false); // Enter / Save unmount the field: its blur must not commit a second time.
    if (!onRename) return <b title={title}>{title}</b>;
    if (draft === null) return <button type="button" className="aw-otitle__name" title={copy.renameTitle} aria-label={`${copy.renameTitle}: ${title}`}
        data-testid="agent-world-object-rename" onClick={() => { settled.current = false; setDraft(title); }}>
        <b>{title}</b><span className="aw-otitle__pencil" aria-hidden="true"><Icon name="edit" size={12} /></span></button>;
    const commit = () => {
        if (settled.current) return;
        settled.current = true;
        const next = draft.trim();
        setDraft(null);
        if (next && next !== title) onRename(next);
    };
    const cancel = () => { settled.current = true; setDraft(null); };
    return <span className="aw-otitle__edit">
        <input className="aw-otitle__input" aria-label={copy.renameTitle} value={draft} maxLength={TITLE_MAX} autoFocus
            onFocus={(e) => e.currentTarget.select()}
            data-testid="agent-world-object-rename-input" onChange={(e) => setDraft(e.target.value)} onBlur={commit}
            onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); commit(); }
                else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
            }} />
        {/* mousedown is prevented so focus stays in the field: the click, not the blur, commits. */}
        <button type="button" className="ds-btn sm icon" data-testid="agent-world-object-rename-save" aria-label={copy.saveTitle} title={copy.saveTitle}
            onMouseDown={(e) => e.preventDefault()} onClick={commit}><Icon name="check" size={14} /></button>
    </span>;
}

function ObjectFoot({ copy, view, foot, setFoot }: { copy: AgentWorldCopy; view: ObjectViewModel; foot: Foot; setFoot: (next: Foot) => void }) {
    const drawer: ReactNode = foot === 'problems' ? view.problems : foot === 'terminal' ? view.terminal : null;
    return (
        <div className="aw-ofoot" data-testid="agent-world-object-foot">
            {drawer ? <div className="aw-ofdrawer">{drawer}</div> : null}
            <div className="aw-ofbar">
                {view.foot}
                {view.problems != null && <button type="button" className="ds-btn sm" aria-pressed={foot === 'problems'} aria-expanded={foot === 'problems'} onClick={() => setFoot(foot === 'problems' ? null : 'problems')}>
                    <Icon name="alert" size={14} /><span>{fillTemplate(copy.problems, { n: view.problemCount ?? 0 })}</span></button>}
                {view.terminal != null && <button type="button" className="ds-btn sm" aria-pressed={foot === 'terminal'} aria-expanded={foot === 'terminal'} onClick={() => setFoot(foot === 'terminal' ? null : 'terminal')}>
                    <Icon name="console-reading" size={14} /><span>{copy.terminal}</span></button>}
                <span className="aw-spacer" />
                <span className="muted" data-testid="agent-world-object-note">{copy.objectNote}</span>
            </div>
        </div>
    );
}
