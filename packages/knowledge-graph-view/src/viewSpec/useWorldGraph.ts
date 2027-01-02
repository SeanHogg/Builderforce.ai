import { createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { KnowledgeGraphState } from '../graphState';
import { fillTemplate, type KnowledgeGraphLabels } from '../labels';
import { counted } from '../surface/plural';
import type { Commit, StoredReviewRun, ViewMode } from '../types';
import type { CameraDef } from '../surface/registry';
import { worldViewItems } from '../surface/CameraMenu';
import { CAMERAS } from '../surface/cameras';
import type { CompareApi } from '../surface/useCompare';
import { CopyDiagnostics } from '../surface/run/CopyDiagnostics';
import { activePhase, lanesOf, rateText, spanText } from '../surface/run/runModel';
import { extractProgress } from '../surface/run/runPace';
import { placePanelIds, rangeCommit, replayCommits, WorldGraphContext, type WorldViewItem } from './worldGraph';
import type { PlaceTab, SiteSignState } from './agentWorldTypes';
import { STAGE_SLOW_MS } from './stageTimings';
import { heightOf, presetOf, questionOf } from './worldAliases';
import { pickSearchFile, searchFileRows } from './searchFiles';
import type { PresetId } from '../surface/overlays';
import type { QuestionId } from '../surface/questions';
import { setBuildingHeight } from '../surface/useBuildingHeight';

interface Input {
    kg: KnowledgeGraphState;
    history: readonly Commit[];
    historyLoading: boolean;
    compare: CompareApi;
    labels: KnowledgeGraphLabels;
    run: StoredReviewRun | null;
    phase: string | undefined;
    fallen: boolean;
    pending: boolean;
    back(): void;
    diagnostics(): string;
    hasChanges: boolean;
    panel: string | null;
    setPanel(id: string | null): void;
    question(id: QuestionId): void;
    setPreset(id: PresetId): void;
    /** When each review run started (ms since epoch). */
    reviewStarts: readonly number[];
    pinpoint: ((file: Blob) => void) | undefined;
    flat: boolean;
    setFlat(flat: boolean): void;
    /** Switches the camera (the shell's `showView` finds it among `cameras` first). */
    setView(id: ViewMode): void;
    noWebgl: boolean;
    /** The camera on show and the ones available (the shell's Views menus and the View crumb). */
    view: string;
    cameras: readonly CameraDef[];
    clearSelection(): void;
    /** The host's ONE composer (the view's `onCompose`); absent ⇒ none. */
    compose?: ((text: string) => void) | undefined;
}
export function useWorldGraph(input: Input) {
    const shell = useContext(WorldGraphContext);
    const current = useRef(input);
    current.current = input;
    // ONE function for as long as the view lives: a host is told of the sites again when this changes (`usePublishProjectSites`).
    const selectRoot = useCallback((id: string) => current.current.kg.selectRoot(id), []);
    const { kg, compare, history, historyLoading, labels, phase, run, fallen, pending, hasChanges, panel, flat, noWebgl, reviewStarts, pinpoint, view, cameras } = input;
    // The Views rows: the ONE list both menus draw (mockup VIEWS, M:3501 / M:3508) — the registry filtered once
    // (`worldCameraRows`), Data listed disabled while it is not available. Keyed on the ids, never the filtered array (a new
    // array each render would republish the chrome every render): the defs are read through the ref, by those ids.
    const cameraIds = cameras.map((c) => c.id).join('|');
    const views: readonly WorldViewItem[] = useMemo(() => {
        const ids = new Set(cameraIds.split('|'));
        return worldViewItems(labels, CAMERAS, current.current.cameras.filter((c) => ids.has(c.id)));
    }, [labels, cameraIds]);
    const { state } = kg.review;
    const running = ['planning', 'running', 'stopping'].includes(state.status);
    const liveRun = run && run.endedAt === undefined ? run : null;
    // The live run's workers (P7.1): the shell stands each one in the World as crew, at the file it reads.
    const reviewCrew = useMemo(() => liveRun ? { runId: liveRun.id, lanes: lanesOf(liveRun, activePhase(liveRun)) } : null, [liveRun]);
    const loading = kg.status === 'loading' || running || !!liveRun;
    const [slow, setSlow] = useState(false);
    useEffect(() => {
        setSlow(false);
        if (!shell || !loading) return;
        const id = setTimeout(() => setSlow(true), STAGE_SLOW_MS);
        return () => clearTimeout(id);
    }, [!!shell, loading, kg.rootId]);
    const site = useMemo<SiteSignState>(() => {
        const status = fallen ? 'view-crashed' : state.status === 'error' ? 'error' : loading ? 'loading' :
            kg.refreshFailed ? 'refreshFailed' : kg.stale ? 'stale' : pending && kg.status === 'ready' ? 'layout-pending' :
            // The list of what was reviewed could not be read: to the sign, the city could not be loaded.
            kg.status === 'error' ? 'load-failed' : kg.status;
        const progress = 'progress' in state ? state.progress : undefined;
        const step = progress?.phase ?? (liveRun && activePhase(liveRun));
        const counting = progress?.phase === 'plan' && progress.done > 0;
        const phaseLabel = step ? labels.phases[step] : undefined;
        const stepText = counting ? fillTemplate(labels.surface.run.review.chipCounting, { files: counted(labels, 'file', progress.done) })
            : progress && progress.total > 0 && (step === 'analyse' || step === 'index' || step === 'judge')
                ? `${phaseLabel} · ${progress.done}/${progress.total}` : phaseLabel;
        const extraction = liveRun && extractProgress(liveRun);
        const read = extraction && extraction.done < extraction.total ? extraction : undefined;
        return { status, ...(status === 'not-here' ? { canSeed: !!kg.notHere?.canSeed } : {}), ...(loading && !running && !liveRun && slow ? { slow } : {}), ...(phase && loading ? { phase } : {}),
            ...(stepText ? { step: stepText } : {}),
            ...(read ? { filesDone: read.done, filesTotal: read.total } : progress?.phase === 'extract' && progress.done < progress.total ? { filesDone: progress.done, filesTotal: progress.total } : {}),
            ...(read?.rate !== undefined ? { rate: rateText(read.rate) } : {}), ...(read?.etaMs !== undefined && read.etaMs > 0 ? { eta: spanText(labels, read.etaMs) } : {}) };
    }, [fallen, state, loading, running, kg.refreshFailed, kg.stale, pending, kg.status, kg.notHere?.canSeed, liveRun, slow, phase, labels]);
    const publish = shell?.publish;
    const choose = shell?.choose;
    // The header search's file rows (mockup M:3278): the graph search's hits, one per file.
    const searchFiles = useMemo(() => searchFileRows(kg.hits), [kg.hits]);
    const canCompose = !!input.compose;
    useEffect(() => {
        if (!publish) return;
        const act = (id: string) => {
            const p = current.current;
            if (id === 'stop') p.kg.review.stop();
            if (id === 'run') p.kg.run();
            if (id === 'start') p.kg.review.answer(true);
            if (id === 'review' || id === 'change') { choose?.('reviews'); p.setPanel('run'); }
            if (id === 'use-server' && p.kg.notHere?.canSeed && p.kg.rootId) p.kg.review.start({ rootId: p.kg.rootId, seed: true });
            if (id === 'retry') { if (p.kg.review.state.status === 'error') { choose?.('reviews'); p.setPanel('run'); } else p.kg.reload(); }
            if (id === 'back') p.back();
        };
        const r = labels.surface.run.review;
        const plan = state.status === 'confirm' ? { summary: [r.tileFiles + ' ' + state.plan.files, r.tileUnchanged + ' ' + state.plan.unchanged,
            r.tileLeftOut + ' ' + state.plan.skipped.length].join(' · '), changeLabel: r.readTitle } : undefined;
        const actionable = !(site.status === 'empty' && !kg.review.available || site.status === 'loading' && !running && !site.slow);
        publish({ site, act: actionable ? act : undefined, search: q => {
            const graph = current.current.kg;
            if (!q && graph.query) { graph.select(null); graph.setFocus([]); }
            void graph.search(q);
        }, searchFiles, openFile: ref => pickSearchFile(current.current.kg, ref), commits: history, hasChanges,
            diagnostics: site.slow ? createElement(CopyDiagnostics, { labels, text: () => current.current.diagnostics() }) : undefined,
            sites: kg.scopes, root: kg.rootId, sitesLabel: labels.surface.header.rootsLabel, viewsLabel: labels.viewModesLabel,
            selectRoot, plan, flat, noWebgl,
            setFlat: next => current.current.setFlat(next), showView: id => {
                const camera = current.current.cameras.find((c) => c.id === id);
                if (camera) current.current.setView(camera.id);
                return !!camera;
            }, view, views,
            clearSelection: () => current.current.clearSelection(), compose: canCompose ? text => current.current.compose?.(text) : undefined, reviewMarks: reviewStarts, reviewCrew, pinpoint,
            colourBy: id => { const preset = presetOf(id); if (preset) current.current.setPreset(preset); return !!preset; },
            heightBy: id => { const height = heightOf(id); if (height) setBuildingHeight(height); return !!height; },
            ask: id => { const question = questionOf(id); if (question) current.current.question(question); return !!question; },
            historyMessage: history.length ? undefined : historyLoading ? labels.surface.sync.deltaLoading : labels.surface.sync.deltaEmpty });
    }, [publish, site, searchFiles, flat, noWebgl, view, views, canCompose, history, hasChanges, choose, kg.notHere?.canSeed, kg.review.available, running, kg.scopes, kg.rootId, labels, state, historyLoading, reviewStarts, reviewCrew, pinpoint, selectRoot]);
    useEffect(() => () => publish?.(null), [publish]);
    const selection = shell?.replay;
    const replaying = useRef(false);
    useEffect(() => {
        if (!selection) return;
        const commit = rangeCommit(replayCommits(history, selection));
        if (commit) {
            compare.open({ source: 'commit', side: 'after', commit });
            current.current.question('changed');
        } else if (replaying.current) {
            compare.pickCommit(null);
            current.current.question('look');
        }
        replaying.current = !!commit;
    }, [selection, history, compare.open, compare.pickCommit]);

    const requested = !shell?.open ? null : shell.placeTab ? placePanelIds[shell.placeTab] ?? null :
        shell.tab === 'reviews' ? 'run' : shell.tab === 'changes' && hasChanges ? 'changes' : null;
    useEffect(() => {
        if (choose && current.current.panel !== requested) current.current.setPanel(requested);
    }, [requested, choose]);
    const place = shell?.place;
    const previousPanel = useRef(panel);
    useEffect(() => {
        if (panel === previousPanel.current) return;
        previousPanel.current = panel;
        if (!choose || !panel || panel === requested) return;
        if (panel === 'run') choose('reviews');
        else if (panel === 'changes') choose('changes');
        else {
            const id = Object.entries(placePanelIds).find(([, value]) => value === panel)?.[0] as PlaceTab | undefined;
            if (id) place?.(id);
        }
    }, [panel, choose, place, requested]);
    useEffect(() => { if (kg.selected) choose?.('selected'); }, [kg.selected, choose]);
    return shell;
}
