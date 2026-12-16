/**
 * A website's own sign on its lot (mockup `lotSignHtml`, M:2780-2785, CSS M:472):
 *
 *   WEBSITE shop-site
 *   ● Running · shop.builderforce.app          (or: Starting… / Not running · Expand to run)
 *   6 files · 1 agent here                     (only when close)
 *   [▶ Expand and run] [Expand]                (Expand and run only while it is stopped)
 *
 * A running lot's top border is the success tone, any other the info tone. Hidden and placed by `WorldSigns`. Both buttons
 * open the lot in the panel (the shell's `openPlace`), where its Run control is.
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
}

export function LotSign({ row, copy, run, files, agentsHere, onOpen }: LotSignProps) {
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
        {onOpen ? <div className="aw-lot-sign__actions">
            {!run ? <button type="button" className="aw-btn aw-btn--primary" onClick={() => onOpen(row.id)}><Icon name="play" size={12} /> {copy.signExpandRun}</button> : null}
            <button type="button" className="aw-btn" onClick={() => onOpen(row.id)}>{copy.signExpand}</button>
        </div> : null}
    </section>;
}

/** A folder's storey label over its building ("pages/ · 3", mockup `filecap`, M:2775). Hidden and placed by `WorldSigns`. */
export function StoreyLabel({ lot, name, files }: { lot: string; name: string; files: number }) {
    return <span className="aw-storey-label" data-storey={`${lot}|${name}`} hidden>{`${name}/ · ${files}`}</span>;
}
