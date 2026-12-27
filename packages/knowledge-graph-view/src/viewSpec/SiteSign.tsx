import { useId, useState, type ReactNode } from 'react';
import type { AgentWorldCopy, SiteSignState, SiteStatus } from './agentWorldTypes';
import type { GraphChrome } from './worldGraph';
import { fillTemplate } from '../template';
import '../stage/world/worldOverlays.css';
import './siteSign.css';

const STATUS_COPY: Record<SiteStatus, keyof AgentWorldCopy> = {
    loading: 'loading',
    idle: 'idle',
    empty: 'empty',
    'not-here': 'notHere',
    error: 'error',
    'load-failed': 'loadFailed',
    stale: 'stale',
    refreshFailed: 'refreshFailed',
    'layout-pending': 'layoutPending',
    'view-crashed': 'viewCrashed',
    ready: 'ready',
};

/** The sign's top border (mockup `s-bad` / `s-ok` / `s-info`; a site at work keeps the warning default). */
export type SignTone = 'bad' | 'ok' | 'info' | 'work';
const STATUS_TONE: Record<SiteStatus, SignTone> = {
    loading: 'work', stale: 'work', idle: 'info', empty: 'info', 'not-here': 'info', 'layout-pending': 'info',
    error: 'bad', 'load-failed': 'bad', refreshFailed: 'bad', 'view-crashed': 'bad', ready: 'ok',
};

/** A missing or zero total is indeterminate. Both the meter and the progress bar use the same fraction. */
function scaledProgress(site: SiteSignState, scale: number): number | null {
    return site.status === 'loading' && site.filesTotal ? (scale * (site.filesDone ?? 0)) / site.filesTotal : null;
}

/** Street level of detail on show, L0 outlines to L3 analysis (mockup `lodNow`): a load fills them in as the files are read. */
export function siteLod(site: SiteSignState): number {
    if (site.status === 'ready') return 3;
    if (site.status === 'stale') return 2;
    return Math.min(3, Math.floor(scaledProgress(site, 4) ?? 0));
}

/** Something is happening at the site: the sign never shrinks to its one-line form (mockup `busy`). */
export const siteBusy = (site: SiteSignState, plan: GraphChrome['plan']): boolean => site.status !== 'ready' || !!plan;

/** One action per site state (§4.6). Stale and ready have none. */
export function signAction(site: SiteSignState): { id: string; label: keyof AgentWorldCopy } | null {
    if (site.status === 'loading' && site.slow) return { id: 'copy-diagnostics', label: 'copyDiagnostics' };
    if (site.status === 'loading') return { id: 'stop', label: 'stop' };
    if (site.status === 'idle') return { id: 'run', label: 'run' };
    if (site.status === 'empty') return { id: 'review', label: 'reviewFolder' };
    if (site.status === 'not-here' && site.canSeed === false) return { id: 'review', label: 'reviewFolder' };
    if (site.status === 'not-here') return { id: 'use-server', label: 'useServer' };
    if (site.status === 'error' || site.status === 'load-failed' || site.status === 'refreshFailed') return { id: 'retry', label: 'retry' };
    if (site.status === 'layout-pending' || site.status === 'view-crashed') return { id: 'back', label: 'backToWorld' };
    return null;
}

/** The plan and diagnostics take the place of the sign's own action. */
export function visibleSignAction(site: SiteSignState, plan: GraphChrome['plan'], diagnostics: ReactNode) {
    return plan || diagnostics ? null : signAction(site);
}

/** The LOD pips, L0-L3, the ones on show lit: one meter for assistive tech, the pips themselves are decoration. */
function LodPips({ level, copy }: { level: number; copy: AgentWorldCopy }) {
    return <span className="aw-lod" role="meter" title={copy.siteLod} aria-label={copy.siteLod}
        aria-valuemin={0} aria-valuemax={3} aria-valuenow={level} aria-valuetext={fillTemplate(copy.siteLodNow, { n: level })}>
        {[0, 1, 2, 3].map(n =>
            <i key={n} aria-hidden="true" data-on={n <= level ? '' : undefined}>{fillTemplate(copy.siteLodLevel, { n })}</i>)}
    </span>;
}

function SiteGuidance({ guidance, named, expanded, toggle }: {
    guidance: NonNullable<SiteSignState['guidance']>; named: boolean; expanded: boolean; toggle: () => void;
}) {
    const guidanceId = useId();
    return <div role="status">
        <p className="aw-sign__status">{guidance.title}</p>
        {named && <button type="button" className="aw-sign__toggle" aria-label={guidance.title}
            aria-expanded={expanded} aria-controls={guidanceId} onClick={toggle}>
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M3 6l5 5 5-5" /></svg>
        </button>}
        <p id={guidanceId} className="aw-sign__meta">{guidance.body}</p>
    </div>;
}

/**
 * The site sign (mockup M:509-527, M:2648-2665). Docked in the stage's corner, or projected at the city gate when the stage
 * publishes an anchor (WP-F's `WorldSigns`); there, far away and idle, it is one line (`data-busy` absent + the anchor's
 * `data-far`), and its top border says the state's tone.
 */
export function SiteSign({ site, siteName, copy, onAction, plan, diagnostics }: { siteName?: string | undefined; diagnostics?: ReactNode; plan?: GraphChrome['plan']; site: SiteSignState; copy: AgentWorldCopy; onAction?: (action: string) => void }) {
    const [expanded, setExpanded] = useState(false);
    const action = visibleSignAction(site, plan, diagnostics);
    const files = site.filesTotal !== undefined
        ? fillTemplate(copy.files, { done: site.filesDone ?? 0, total: site.filesTotal })
        : null;
    const progress = scaledProgress(site, 100);
    return (
        <aside className="aw-sign" data-testid="agent-world-site-sign" data-named={siteName ? '' : undefined} data-status={site.status} data-tone={STATUS_TONE[site.status]}
            data-busy={siteBusy(site, plan) ? '' : undefined} data-guidance={site.guidance ? '' : undefined} aria-live={site.guidance ? undefined : 'polite'}>
            <div className="aw-sign__hd"><p className="aw-sign__title">{copy.signTitle}</p>
                {siteName && <b className="aw-sign__name" title={siteName}>{siteName}</b>}
                <LodPips level={siteLod(site)} copy={copy} /></div>
            {site.guidance ? <SiteGuidance guidance={site.guidance} named={!!siteName} expanded={expanded} toggle={() => setExpanded(value => !value)} />
                : <p className="aw-sign__status">{copy[STATUS_COPY[site.status]]}</p>}
            <div className="aw-sign__body">
                {site.step ? <p className="aw-sign__meta">{site.step}</p> : null}
                {site.phase ? <p className="aw-sign__meta">{fillTemplate(copy.now, { phase: site.phase })}</p> : null}
                {files ? <p className="aw-sign__meta">{files}</p> : null}
                {progress !== null ? <div className="aw-sign__bar" aria-hidden="true"><i style={{ width: Math.min(100, progress).toFixed(0) + '%' }} /></div> : null}
                {site.rate ? <p className="aw-sign__meta">{copy.rate}: {site.rate}</p> : null}
                {site.eta ? <p className="aw-sign__meta">{copy.eta}: {site.eta}</p> : null}
                {plan && onAction && <div><p>{plan.summary}</p>
                    <button className="aw-btn" type="button" onClick={() => onAction('start')}>{copy.acceptStart}</button>
                    <button className="aw-btn" type="button" onClick={() => onAction('change')}>{plan.changeLabel}</button></div>}
                {diagnostics}
                {action && onAction ? (
                    <button type="button" className="aw-btn" data-testid={`agent-world-site-${action.id}`} onClick={() => onAction(action.id)}>
                        {copy[action.label]}
                    </button>
                ) : null}
            </div>
        </aside>
    );
}
