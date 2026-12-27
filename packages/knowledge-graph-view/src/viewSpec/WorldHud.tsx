/** The world HUD, to the mockup (596-614): breadcrumb, the knowledge view's question / Colour by / Height slot, the Look / Walk / Design switch, and the chips. */
import { useContext, useEffect } from 'react';
import { useCopyText } from '../copyText';
import { fillTemplate } from '../template';
import type { AgentWorldCopy } from './agentWorldTypes';
import { ToastContext } from './useToast';
import { WorldCrumbs } from './WorldCrumbs';
import type { SceneChrome } from './worldGraph';
import { MODE_BUTTONS, WorldModeContext } from './worldMode';
import type { KnowledgeGraphLabels } from '../labels';
import { WorldHudPending } from './WorldHudPending';

export interface WorldHudProps {
    copy: AgentWorldCopy;
    /** The stage's breadcrumbs and diagram; absent while no stage is published. */
    scene: SceneChrome | null;
    /** Another view of the same marks is on show (not the city): its name and the way home. Null at the city. */
    view?: { label: string; onHome(): void } | null;
    /** The host's breadcrumb text, used when no stage publishes crumbs. */
    breadcrumb?: string | undefined;
    /** The mount point the knowledge view portals its question / Colour by / Height controls into. */
    setHudSlot: (node: HTMLDivElement | null) => void;
    /** No knowledge view has published (no project, or one still loading): the row's words, drawn disabled with why (`WorldHudPending`). Null once it has. */
    pending?: KnowledgeGraphLabels | null | undefined;
    needsCount: number;
    onNeeds: () => void;
    notInView?: number | undefined;
    onNotInView: (() => void) | undefined;
    live: boolean;
    onBackToLive: () => void;
    onOpenOnGithub: (() => void) | undefined;
    focus: { name: string; clear(): void } | null;
}

export function WorldHud({ copy, scene, view, breadcrumb, setHudSlot, pending, needsCount, onNeeds, notInView, onNotInView, live, onBackToLive, onOpenOnGithub, focus }: WorldHudProps) {
    const { mode, setMode } = useContext(WorldModeContext);
    const toast = useContext(ToastContext);
    const copier = useCopyText();
    const crumbs = scene?.crumbs ?? [];
    const diagram = scene?.diagram ?? null;
    useEffect(() => { if (copier.status === 'copied') toast.say(copy.copiedMermaid); }, [copier.status, toast, copy.copiedMermaid]);
    return (
        <div className="aw-topbar" data-testid="agent-world-topbar">
            {/* Mockup renderCrumbs (M:4127): away from the city the trail is "⌂ › View: X"; home goes back to the city. */}
            {view ? <WorldCrumbs copy={copy} crumbs={[{ depth: 0, name: copy.home }, { depth: 1, name: fillTemplate(copy.viewCrumb, { name: view.label }) }]} onCrumb={() => view.onHome()} />
                : crumbs.length > 1 ? <WorldCrumbs copy={copy} crumbs={crumbs} onCrumb={depth => scene?.climb(depth)} />
                : breadcrumb && !scene ? <p className="hud aw-hud">{breadcrumb}</p> : null}
            <div ref={setHudSlot} className="hud aw-hud-slot" data-testid="agent-world-hud" />
            {pending ? <WorldHudPending labels={pending} reason={copy.hudPending} /> : null}
            <div className="hud ds-tabs aw-modes" role="group" aria-label={copy.modeGroup} data-testid="agent-world-modes">
                {MODE_BUTTONS.map(b => (
                    <button key={b.id} type="button" className="ds-tab" aria-label={copy[b.labelKey]} aria-pressed={mode === b.id} title={copy[b.hintKey]} onClick={() => setMode(b.id)}>
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d={b.path} />
                            {b.circle && <circle cx={b.circle[0]} cy={b.circle[1]} r={b.circle[2]} />}
                        </svg><span className="lbl">{copy[b.labelKey]}</span>
                    </button>
                ))}
            </div>
            {needsCount > 0 ? <button type="button" className="ds-chip aw-needs" data-testid="agent-world-needs" onClick={onNeeds}>{fillTemplate(copy.needsYouCount, { n: needsCount })}</button> : null}
            {notInView ? <button type="button" className="hud aw-hidden-chip" data-testid="agent-world-not-in-view" disabled={!onNotInView} onClick={onNotInView}>{fillTemplate(copy.notInView, { n: notInView })}</button> : null}
            <div className="aw-notes">
                {live ? null : <div className="hud aw-replaybar" role="status" data-testid="agent-world-replaybar"><span>{copy.replayingCommit}</span>
                    <button type="button" className="ds-btn sm" onClick={onBackToLive}>{copy.backToLive}</button>
                    {onOpenOnGithub ? <button type="button" className="ds-btn sm" data-testid="agent-world-open-github" onClick={onOpenOnGithub}>{copy.openOnGithub}</button> : null}</div>}
                {crumbs.length > 1 ? <div className="hud aw-sitenote" role="status" data-testid="agent-world-sitenote">
                    <span>{fillTemplate(copy.insideSite, { name: crumbs.at(-1)!.name })}</span>
                    <button type="button" className="ds-btn sm" onClick={() => scene?.climb(0)}>{copy.backToCity}</button></div> : null}
                {diagram ? <div className="hud aw-diagramchip" data-testid="agent-world-diagram">
                    <span>{diagram.where ? fillTemplate(copy.diagramOnWhere, { where: diagram.where, name: diagram.name }) : fillTemplate(copy.diagramOn, { name: diagram.name })}</span>
                    <button type="button" className="ds-btn sm" onClick={() => void copier.copy(diagram.mermaid())}>{copy.copyMermaid}</button>
                    <button type="button" className="ds-btn sm" onClick={diagram.close}>{copy.close}</button></div> : null}
                {focus ? <div className="hud aw-focuschip" data-testid="agent-world-focus">
                    <span>{fillTemplate(copy.focusedOn, { name: focus.name })}</span>
                    <button type="button" aria-label={copy.clearFocus} title={copy.clearFocus} onClick={focus.clear}>×</button></div> : null}
            </div>
        </div>
    );
}
