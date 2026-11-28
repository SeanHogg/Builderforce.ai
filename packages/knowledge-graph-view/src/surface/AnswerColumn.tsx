/**
 * The Answer column as the root assembles it: the right column's drawer (`Drawer.tsx`) with its Act tab built here: the as-of line, then the Act panel (the cards,
 * the queue, the findings) holding the Insights and the lens panel in its Details. The root owns the state; this reads it and lays the column out, so the root only names
 * the column.
 */

import type { Finding, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { KnowledgeGraphLabels } from '../labels';
import type { LensDef } from '../lenses';
import { InsightsPanel } from '../insights/InsightsPanel';
import { LensPanel } from '../LensPanel';
import type { ComposeFn, EvidenceSide, FindingEvidence, KnowledgeGraphSource, LensId, SourceLocation, ViewMode } from '../types';
import type { KnowledgeGraphState } from '../useKnowledgeGraph';
import { ActPanel } from './ActPanel';
import { AnswerAsOf } from './AnswerAsOf';
import { Drawer, type AnswerColumn as ColumnPlace } from './Drawer';
import type { PanelProps, SurfaceEnv } from './registry';
import { reviewRequestOf } from './reviewRunAction';
import type { ReviewsPanel } from './run/useReviewsPanel';
import type { ActFindings } from './useActFindings';
import { useChangedSinceReview } from './useChangedSinceReview';
import type { DrawerState } from './useDrawer';
import type { SyncRead } from './useSyncStatus';
import type { SurfaceModel } from './useSurface';
import type { QuestionId } from './questions';

export interface AnswerColumnProps {
    column: ColumnPlace;
    kg: KnowledgeGraphState;
    source: KnowledgeGraphSource;
    labels: KnowledgeGraphLabels;
    graph: KnowledgeGraph;
    env: SurfaceEnv;
    surface: SurfaceModel;
    drawer: DrawerState;
    act: ActFindings;
    mode: ViewMode;
    lens: LensDef;
    cameras: readonly ViewMode[];
    scopeName: string | null;
    pathTitle: string | null | undefined;
    rootTitle: string;
    diagnostics: PanelProps['diagnostics'];
    sync: SyncRead;
    sourcesTick: number;
    history: PanelProps['history'];
    reviewsPanel: ReviewsPanel;
    lastReviewedAt: string | undefined;
    revision: PanelProps['revision'];
    /** Both sides' evidence (the lens panel's Compare) and the one on show (the cards). */
    evidence: ((f: Finding, side: EvidenceSide) => FindingEvidence[]) | undefined;
    evidenceOf: ((f: Finding) => FindingEvidence[]) | undefined;
    onOpenSource: ((location: SourceLocation) => void) | undefined;
    onCompose: ComposeFn | undefined;
    onCamera(mode: ViewMode): void;
    onShow(refs: string[]): void;
    onPickQuestion(id: QuestionId): void;
    onPickLens(id: LensId): void;
}

export function AnswerColumn(p: AnswerColumnProps) {
    const { kg, source, labels, graph, surface, act, mode, lens, reviewsPanel } = p;
    const changed = useChangedSinceReview(kg.rootId);
    const reviewStatus = kg.review.state.status;
    const busy = reviewStatus === 'planning' || reviewStatus === 'confirm' || reviewStatus === 'running' || reviewStatus === 'stopping';
    const live = reviewsPanel.runRead.live;
    const running = busy || (!!live && live.endedAt === undefined);
    // Exclude from review (PRD 41 A9): the host writes the ignore file, then the normal plan, estimate, confirm review starts.
    const copyFix = source.folders && kg.rootId
        ? { exclude: (copy: string) => source.folders!.exclude(kg.rootId!, copy), rereview: () => kg.review.start({ rootId: kg.rootId! }), busy: reviewStatus === 'planning' || reviewStatus === 'confirm' || reviewStatus === 'running' }
        : undefined;
    const onUpdate = kg.review.available && kg.rootId ? () => kg.review.start(reviewRequestOf(kg.rootId), { autoConfirm: true }) : undefined;
    return (
        <Drawer
            drawer={p.drawer} column={p.column} graph={graph} env={p.env} labels={labels} surface={surface} source={source} rootId={kg.rootId ?? undefined}
            rootTitle={p.rootTitle} onChanged={kg.reload} diagnostics={p.diagnostics} sync={p.sync} sourcesTick={p.sourcesTick} history={p.history} runs={reviewsPanel.runs} reviews={reviewsPanel.reviews}
            lastReviewedAt={p.lastReviewedAt} revision={p.revision}
            onResendSkipped={source.review && kg.rootId ? () => { const id = kg.rootId!; reviewsPanel.setPanel(null); kg.review.start({ rootId: id, force: true }); } : undefined}
            onCamera={p.onCamera} cameras={p.cameras} onShow={p.onShow} onCompose={p.onCompose}
            act={(
                <>
                    <AnswerAsOf labels={labels} lastReviewedAt={p.lastReviewedAt} changed={changed.length} running={running} onUpdate={onUpdate} />
                    <ActPanel
                        graph={graph} findings={act.findings} listedFindings={act.listedFindings} lensName={labels.lenses[lens.id]} labels={labels} station={surface.station} stations={surface.stations.stations} scopeName={p.scopeName}
                        showFindings={mode !== 'list'} onClearScope={() => surface.selectLine(null)} onShow={p.onShow} onCompose={p.onCompose} onResolve={surface.resolve}
                        evidence={p.evidenceOf} onOpenSource={p.onOpenSource} canApply={act.canApplyFor} resolved={act.resolvedFixes} onOpenPanel={reviewsPanel.setPanel} path={surface.path} step={surface.step} pathTitle={p.pathTitle}
                        model={surface.stations} copyFix={copyFix} onAskUntested={() => p.onPickQuestion('untested')} changedPartners={act.changedPartners}
                    >
                        <InsightsPanel graph={graph} labels={labels} lenses={kg.lenses.map((l) => l.id)} onLens={p.onPickLens} onShow={p.onShow} findingKinds={mode !== 'list'} />
                        <LensPanel graph={graph} lens={lens} requested={kg.requested} baseline={kg.baseline} current={kg.graph} labels={labels} evidence={p.evidence} onOpenSource={p.onOpenSource} />
                    </ActPanel>
                </>
            )}
        />
    );
}
