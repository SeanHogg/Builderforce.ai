import type { CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { EvermindBuildPanel } from '@/domains/workflow/presentation/EvermindBuildPanel';
import { AITrainingPanel } from '../canvasLazyPanels';
import { useCanvasFocusSlice, useCanvasGraph } from '../canvasBoardSlices';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { trainingJobArtifactLabel } from '@/lib/trainingJobArtifact';
import styles from '../styles/stage.module.css';

const TRAINING_BODY_STYLE: CSSProperties = { overflow: 'auto', background: 'var(--bg-elevated)', justifyContent: 'center', padding: 20 };

/** The workspaces that open OVER the board — a build (the Builder object's workspace), the in-browser Evermind runner,
 *  and the adapter studio — each reporting back onto the card it was opened from. */
export function CanvasWorkspaceOverlays() {
  const t = useTranslations('creationCanvas');
  const { notify } = useCanvasSessionFacts();
  const { setNodes } = useCanvasGraph();
  const { trainingFocus, setTrainingFocus } = useCanvasFocusSlice();
  const { evermindBuild, setEvermindBuild } = useCanvasActionGroup('publishing');
  return <>

        {/* The in-browser Evermind runner, over the section that holds the build steps.
            A panel rather than a modal, like every other canvas surface — the board it
            is reporting on stays visible behind it. */}
        {evermindBuild && <EvermindBuildPanel
          open
          onClose={() => setEvermindBuild(null)}
          graph={evermindBuild.graph}
          workflowName={evermindBuild.name}
          projectId={evermindBuild.projectId}
        />}
        {trainingFocus && <section className={styles.workflowFocus} role="dialog" aria-modal="true" aria-label={t('evermindAdapterStudio')}>
          <header><div><strong>{t('trainEvermindOnCanvas')}</strong><small>{t('trainEvermindHint')}</small></div><button type="button" onClick={() => setTrainingFocus(null)} aria-label={t('closeAdapterStudio')}>×</button></header>
          <div className={styles.workflowFocusBody} style={TRAINING_BODY_STYLE}>
            <AITrainingPanel
              projectId={trainingFocus.projectId}
              initialDataMode={trainingFocus.localOnly ? 'local-only' : 'workspace'}
              workspaceEnabled={!trainingFocus.localOnly}
              onJobCompleted={(job) => {
                setNodes((current) => current.map((node) => node.id === trainingFocus.nodeId ? { ...node, data: { ...node.data, status: t('statusAdapterTrained'), trainingJobId: job.id, adapterArtifact: trainingJobArtifactLabel(job), model: job.base_model, loraRank: job.lora_rank } } : node));
                notify(t('adapterTrained'));
              }}
              onLocalArtifactCompleted={(artifact) => {
                setNodes((current) => current.map((node) => node.id === trainingFocus.nodeId ? { ...node, data: { ...node.data, status: t('statusLocalAdapterTrained'), adapterArtifact: `local://${artifact.filename}`, trainableParams: artifact.trainableParams } } : node));
                notify(t('localAdapterTrained'));
              }}
              onModelPublished={(model) => {
                setNodes((current) => current.map((node) => node.id === trainingFocus.nodeId ? { ...node, data: { ...node.data, status: t('statusPublished'), model: model.ref, modelSlug: model.slug, evermindRef: model.evermindRef, publishedAt: new Date().toISOString() } } : node));
                notify(t('noticeEvermindPublished', { ref: model.ref }));
              }}
            />
          </div>
        </section>}
  </>;
}
