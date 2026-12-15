import type { AgentWorldCopy, SiteSignState, SiteStatus } from './agentWorldTypes';
import { fillTemplate } from '../template';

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

/** The sign's own action button shows only when it has no plan or diagnostics in its place. */
export function signShowsAction(site: SiteSignState, plan: unknown, diagnostics: unknown): boolean {
    return !plan && !diagnostics && signAction(site) !== null;
}

export function SiteSign({ site, copy, onAction, plan, diagnostics }: { diagnostics?: import('react').ReactNode; plan?: { summary: string; changeLabel: string } | undefined; site: SiteSignState; copy: AgentWorldCopy; onAction?: (action: string) => void }) {
    const action = signAction(site);
    const files = site.filesTotal !== undefined
        ? fillTemplate(copy.files, { done: site.filesDone ?? 0, total: site.filesTotal })
        : null;
    return (
        <aside className="aw-sign" data-testid="agent-world-site-sign" data-status={site.status} aria-live="polite">
            <p className="aw-sign__title">{copy.signTitle}</p>
            <p className="aw-sign__status">{copy[STATUS_COPY[site.status]]}</p>
            {site.step ? <p className="aw-sign__meta">{site.step}</p> : null}
            {site.phase ? <p className="aw-sign__meta">{fillTemplate(copy.now, { phase: site.phase })}</p> : null}
            {files ? <p className="aw-sign__meta">{files}</p> : null}
            {site.rate ? <p className="aw-sign__meta">{copy.rate}: {site.rate}</p> : null}
            {site.eta ? <p className="aw-sign__meta">{copy.eta}: {site.eta}</p> : null}
            {plan && onAction && <div><p>{plan.summary}</p>
                <button className="aw-btn" type="button" onClick={() => onAction('start')}>{copy.acceptStart}</button>
                <button className="aw-btn" type="button" onClick={() => onAction('change')}>{plan.changeLabel}</button></div>}
            {diagnostics}
            {signShowsAction(site, plan, diagnostics) && action && onAction ? (
                <button type="button" className="aw-btn" data-testid={`agent-world-site-${action.id}`} onClick={() => onAction(action.id)}>
                    {copy[action.label]}
                </button>
            ) : null}
        </aside>
    );
}
