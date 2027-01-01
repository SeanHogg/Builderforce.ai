/** The world HUD, to the mockup (596-614): breadcrumb, the knowledge view's question / Colour by / Height slot, the Look / Walk / Design switch, and the chips. */
import { useContext, useEffect, type ReactNode } from 'react';
import { useCopyText } from '../copyText';
import { fillTemplate } from '../template';
import type { AgentWorldCopy } from './agentWorldTypes';
import { ToastContext } from './useToast';
import { WorldCrumbs } from './WorldCrumbs';
import type { SceneChrome } from './worldGraph';
import { MODE_BUTTONS, WorldModeContext, type WorldMode } from './worldMode';
import { IconBar, type IconName } from '@builderforce/design-system/react';
import type { KnowledgeGraphLabels } from '../labels';
import { WorldHudPending } from './WorldHudPending';
import type { WorldTownsView } from './useWorldTowns';

interface NoteAction { id: string; label: string; icon: IconName; run(): void; testId?: string }

/** What a note on the stage can do (back to live, close the diagram…), as one icon row after its words. */
function NoteActions({ label, items }: { label: string; items: readonly NoteAction[] }) {
    return <IconBar mode="actions" label={label} value={null}
        items={items.map(({ testId, ...item }) => ({ ...item, data: { 'data-testid': testId } }))} />;
}

export interface WorldHudProps {
    copy: AgentWorldCopy;
    /** The stage's breadcrumbs and diagram; absent while no stage is published. */
    scene: SceneChrome | null;
    /** Another view of the same marks is on show (not the city): its name and the way home. Null at the city. */
    view?: { label: string; onHome(): void } | null;
    /** World › Town › Place, while the camera is at one (`useWorldTowns`). */
    town?: Pick<WorldTownsView, 'trail' | 'climb'>;
    /** The host's breadcrumb text, used when no stage publishes crumbs. */
    breadcrumb?: string | undefined;
    /** The mount point the knowledge view portals its question / Colour by / Height controls into. */
    setHudSlot: (node: HTMLDivElement | null) => void;
    /** No knowledge view has published (no project, or one still loading): the row's words, drawn disabled with why (`WorldHudPending`). Null once it has. */
    pending?: KnowledgeGraphLabels | null | undefined;
    notInView?: number | undefined;
    onNotInView: (() => void) | undefined;
    live: boolean;
    onBackToLive: () => void;
    onOpenOnGithub: (() => void) | undefined;
    focus: { name: string; clear(): void } | null;
    /** The elevators (a code building's, the HQ's): last in the bar's own flow, so they never stand on its controls. */
    elevator?: ReactNode;
}

export function WorldHud({ copy, scene, view, town, breadcrumb, setHudSlot, pending, notInView, onNotInView, live, onBackToLive, onOpenOnGithub, focus, elevator }: WorldHudProps) {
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
                : town && town.trail.length > 1 ? <WorldCrumbs copy={copy} crumbs={town.trail} onCrumb={town.climb} named />
                : breadcrumb && !scene ? <p className="hud aw-hud">{breadcrumb}</p> : null}
            <div ref={setHudSlot} className="hud aw-hud-slot" data-testid="agent-world-hud" />
            {pending ? <WorldHudPending labels={pending} reason={copy.hudPending} /> : null}
            <IconBar className="hud aw-modes" mode="toggle" label={copy.modeGroup} data={{ 'data-testid': 'agent-world-modes' }} value={mode} onPick={id => setMode(id as WorldMode)}
                items={MODE_BUTTONS.map(b => ({ id: b.id, label: copy[b.labelKey], name: copy[b.labelKey], icon: b.icon, title: copy[b.hintKey] }))} />
            {notInView ? <button type="button" className="hud aw-hidden-chip" data-testid="agent-world-not-in-view" disabled={!onNotInView} onClick={onNotInView}>{fillTemplate(copy.notInView, { n: notInView })}</button> : null}
            <div className="aw-notes">
                {live ? null : <div className="hud aw-replaybar" role="status" data-testid="agent-world-replaybar"><span>{copy.replayingCommit}</span>
                    <NoteActions label={copy.replayingCommit} items={[
                        { id: 'live', label: copy.backToLive, icon: 'activity', run: onBackToLive },
                        ...(onOpenOnGithub ? [{ id: 'github', label: copy.openOnGithub, icon: 'external-link', run: onOpenOnGithub, testId: 'agent-world-open-github' } as const] : []),
                    ]} /></div>}
                {crumbs.length > 1 ? <div className="hud aw-sitenote" role="status" data-testid="agent-world-sitenote">
                    <span>{fillTemplate(copy.insideSite, { name: crumbs.at(-1)!.name })}</span>
                    <NoteActions label={copy.home} items={[{ id: 'city', label: copy.backToCity, icon: 'home', run: () => scene?.climb(0) }]} /></div> : null}
                {diagram ? <div className="hud aw-diagramchip" data-testid="agent-world-diagram">
                    <span>{diagram.where ? fillTemplate(copy.diagramOnWhere, { where: diagram.where, name: diagram.name }) : fillTemplate(copy.diagramOn, { name: diagram.name })}</span>
                    <NoteActions label={diagram.name} items={[
                        { id: 'copy', label: copy.copyMermaid, icon: 'copy', run: () => void copier.copy(diagram.mermaid()) },
                        { id: 'close', label: copy.close, icon: 'close', run: diagram.close },
                    ]} /></div> : null}
                {focus ? <div className="hud aw-focuschip" data-testid="agent-world-focus">
                    <span>{fillTemplate(copy.focusedOn, { name: focus.name })}</span>
                    <NoteActions label={focus.name} items={[{ id: 'clear', label: copy.clearFocus, icon: 'close', run: focus.clear }]} /></div> : null}
            </div>
            {elevator}
        </div>
    );
}
