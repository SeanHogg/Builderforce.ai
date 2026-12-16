import type { ReactNode } from 'react';
import type { AgentWorldCopy, SiteSignState, SiteStatus } from './agentWorldTypes';
import { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
import { signAction } from './SiteSign';
import './stageVeil.css';

type Kind = 'loading' | 'empty' | 'failed';

/** Only these states cover the stage; every other state is already drawn by the world or the sign. */
const VEIL_KIND: Partial<Record<SiteStatus, Kind>> = {
    loading: 'loading',
    empty: 'empty',
    'load-failed': 'failed',
    error: 'failed',
    'view-crashed': 'failed',
};

const VEIL_COPY: Record<Kind, { title: keyof AgentWorldCopy; body: keyof AgentWorldCopy }> = {
    loading: { title: 'veilLoadingTitle', body: 'veilLoadingBody' },
    empty: { title: 'veilEmptyTitle', body: 'veilEmptyBody' },
    failed: { title: 'veilFailedTitle', body: 'veilFailedBody' },
};

/** A card over the stage so it is never plain grey (loading, empty or failed). Text only, no HTML injection. */
export function StageVeil({ site, copy: copyProp, diagnostics, onAction, actionShown }: {
    site: SiteSignState;
    /** The same action is already on the site sign, so the card does not offer it twice. */
    actionShown?: boolean | undefined;
    copy?: Partial<AgentWorldCopy> | undefined;
    diagnostics?: ReactNode;
    onAction?: ((action: string) => void) | undefined;
}) {
    const kind = VEIL_KIND[site.status];
    if (!kind) return null;
    const copy = { ...AGENT_WORLD_COPY_EN, ...copyProp };
    const action = actionShown ? null : signAction(site);
    const known = site.filesTotal !== undefined && site.filesTotal > 0;
    const percent = known ? Math.min(100, Math.round(((site.filesDone ?? 0) / site.filesTotal!) * 100)) : undefined;
    return (
        <div className="aw-veil" data-testid="agent-world-veil" data-status={site.status} data-kind={kind}>
            <div className="aw-veil__card ds-card" role={kind === 'failed' ? 'alert' : 'status'}>
                <h2 className="aw-veil__title">{copy[VEIL_COPY[kind].title]}</h2>
                <p>{copy[VEIL_COPY[kind].body]}</p>
                {kind === 'loading' ? (
                    <div className="aw-veil__bar" role="progressbar" aria-label={copy.loading} data-indeterminate={percent === undefined || undefined}
                        {...(percent !== undefined && { 'aria-valuenow': percent, 'aria-valuemin': 0, 'aria-valuemax': 100 })}>
                        <span style={percent !== undefined ? { width: `${percent}%` } : undefined} />
                    </div>
                ) : null}
                {kind === 'failed' && diagnostics ? <details><summary>{copy.veilDetails}</summary>{diagnostics}</details> : null}
                {action && onAction ? (
                    <button type="button" className="aw-btn" data-testid={`agent-world-veil-${action.id}`} onClick={() => onAction(action.id)}>{copy[action.label]}</button>
                ) : null}
            </div>
        </div>
    );
}
