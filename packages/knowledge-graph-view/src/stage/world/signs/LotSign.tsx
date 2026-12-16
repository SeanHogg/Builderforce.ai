/**
 * A website's own sign on its lot (mockup `lotSignHtml`, M:2780-2785, CSS M:472):
 *
 *   WEBSITE shop-site
 *   ● Running · shop.builderforce.app          (or: Starting… / Not running · Expand to run)
 *   6 files · 1 agent here                     (only when close)
 *   [▶ Expand and run] [Expand]                (Expand and run only while it is stopped)
 *   Open in the panel                          (instead, while the lot is the object the panel shows)
 *
 * A running lot's top border is the success tone, any other the info tone. Hidden and placed by `WorldSigns`. Expand opens
 * the lot in the panel (the shell's `openPlace`); Expand and run also runs it there (the site's `placeAction`, the panel's
 * own Play). While the lot is open, "Open in the panel" brings that panel forward.
 */

import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy, AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { fillTemplate } from '../../../template';
import type { LotRunState } from './lotAnchors';

export interface LotSignProps {
    row: AgentWorldRow;
    copy: AgentWorldCopy;
    run?: LotRunState;
    /** Files on the lot; absent ⇒ not said. */
    files?: number;
    agentsHere: number;
    onOpen?: (id: string) => void;
    /** Opens and runs the lot (the panel's Play); absent ⇒ Expand and run only opens it. */
    onRun?: (id: string) => void;
    /** The lot is the object the panel shows now. */
    open?: boolean;
    /** Brings the open object's panel forward. */
    onFocus?: () => void;
}

export function LotSign({ row, copy, run, files, agentsHere, onOpen, onRun, open, onFocus }: LotSignProps) {
    const counts = [
        files !== undefined ? fillTemplate(copy.signFiles, { n: files }) : null,
        agentsHere === 1 ? copy.signAgentHere : fillTemplate(copy.signAgentsHere, { n: agentsHere }),
    ].filter(Boolean).join(' · ');
    return <section className="aw-lot-sign ds-card" data-lot-sign={row.id} data-run={run ?? 'stopped'} aria-label={row.title} hidden>
        <div className="aw-sign__hd"><span className="aw-sign__kind">{copy.signWebsite}</span><b>{row.title}</b></div>
        <p className="aw-lot-sign__line">{run === 'running'
            ? <><span className="aw-lot-sign__dot" aria-hidden="true" />{row.url ? `${copy.signRunning} · ${row.url}` : copy.signRunning}</>
            : run === 'starting' ? copy.startingVeil : copy.signStopped}</p>
        <p className="aw-lot-sign__facts">{counts}</p>
        {open ? <div className="aw-lot-sign__actions" data-open="">
            {onFocus ? <button type="button" className="aw-btn" onClick={onFocus}>{copy.signInPanel}</button> : <span className="aw-lot-sign__open">{copy.signInPanel}</span>}
        </div> : onOpen ? <div className="aw-lot-sign__actions">
            {!run ? <button type="button" className="aw-btn aw-btn--primary" onClick={() => (onRun ?? onOpen)(row.id)}><Icon name="play" size={12} /> {copy.signExpandRun}</button> : null}
            <button type="button" className="aw-btn" onClick={() => onOpen(row.id)}>{copy.signExpand}</button>
        </div> : null}
    </section>;
}

/** A folder's storey label over its building ("pages/ · 3", mockup `filecap`, M:2775). Hidden and placed by `WorldSigns`. */
export function StoreyLabel({ lot, name, files }: { lot: string; name: string; files: number }) {
    return <span className="aw-storey-label" data-storey={`${lot}|${name}`} hidden>{`${name}/ · ${files}`}</span>;
}
