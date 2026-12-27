/**
 * The ONE Model Studio (docs/specs/own-model.md §5, UP-G006): every Own Model surface behind one
 * tab strip, mounted the same way by the web workspace and the VS Code webview (and so Synapse).
 * The tabs are registry data (`TABS`), each a label key and a render; the container holds only
 * which tab is open and which journey the timeline shows.
 */
import { useState, type ReactNode } from 'react';
import type { PublishedEvermindResult } from './client';
import { useStudioT } from './host/ModelStudioHost';
import type { StudioProjectFile, TrainingJob } from './types';
import { OptimizationPanel } from './components/optimization/OptimizationPanel';
import { AITrainingPanel } from './components/training/AITrainingPanel';
import { BenchmarkPanel } from './components/finetune/BenchmarkPanel';
import { FinetuneStudioPanel, type FinetuneDestination } from './components/finetune/FinetuneStudioPanel';
import { ModelExportPanel } from './components/finetune/ModelExportPanel';
import { BuildDatasetPanel } from './components/dataset/BuildDatasetPanel';
import { MyModelsList } from './components/models/MyModelsList';
import { PipelineTimeline } from './components/timeline/PipelineTimeline';

export const MODEL_STUDIO_TABS = ['overview', 'train', 'datasets', 'optimize', 'models', 'evaluate', 'export', 'timeline'] as const;
export type ModelStudioTab = (typeof MODEL_STUDIO_TABS)[number];

export function isModelStudioTab(value: unknown): value is ModelStudioTab {
  return typeof value === 'string' && (MODEL_STUDIO_TABS as readonly string[]).includes(value);
}

export interface ModelStudioProps {
  projectId: number | string;
  initialTab?: ModelStudioTab;
  files?: StudioProjectFile[];
  onOpenFile?(path: string): void;
  /** Overrides where the overview's calls to action go; by default they switch tabs here. */
  onGoToTab?(destination: FinetuneDestination): void;
  onLog?(message: string): void;
  onJobCompleted?(job: TrainingJob): void;
  onModelPublished?(model: PublishedEvermindResult): void;
  /** Bumped by the host when its datasets change; a dataset built here bumps it too. */
  datasetsVersion?: number;
}

/** Where the overview's calls to action land when the host does not route them. */
const DESTINATION_TABS: Record<FinetuneDestination, ModelStudioTab> = {
  files: 'datasets',
  train: 'train',
  publish: 'models',
};

interface TabContext {
  props: ModelStudioProps;
  traceId: string | null;
  datasetsVersion: number;
  switchTo(tab: ModelStudioTab): void;
  goTo(destination: FinetuneDestination): void;
  openJourney(traceId: string): void;
  datasetBuilt(): void;
}

const TABS: ReadonlyArray<{ id: ModelStudioTab; render(ctx: TabContext): ReactNode }> = [
  { id: 'overview', render: (c) => <FinetuneStudioPanel projectId={c.props.projectId} files={c.props.files} onOpenFile={c.props.onOpenFile} onGoToTab={c.goTo} /> },
  {
    id: 'train',
    render: (c) => (
      <AITrainingPanel
        projectId={c.props.projectId} onLog={c.props.onLog} onJobCompleted={c.props.onJobCompleted}
        onModelPublished={c.props.onModelPublished} datasetsVersion={c.datasetsVersion}
      />
    ),
  },
  { id: 'datasets', render: (c) => <BuildDatasetPanel projectId={c.props.projectId} onBuilt={c.datasetBuilt} onOpenJourney={c.openJourney} /> },
  {
    id: 'optimize', render: (c) => (
      <OptimizationPanel key={c.props.projectId} projectId={c.props.projectId} datasetsVersion={c.datasetsVersion}
        openDatasets={() => c.switchTo('datasets')} openModels={() => c.switchTo('models')} openExport={() => c.switchTo('export')} openJourney={c.openJourney} />
    ),
  },
  { id: 'models', render: (c) => <MyModelsList onOpenJourney={c.openJourney} /> },
  { id: 'evaluate', render: () => <BenchmarkPanel /> },
  { id: 'export', render: () => <ModelExportPanel /> },
  { id: 'timeline', render: (c) => <PipelineTimeline traceId={c.traceId} projectId={c.props.projectId} /> },
];

export function ModelStudio(props: ModelStudioProps) {
  const t = useStudioT('modelStudio');
  const [tab, setTab] = useState<ModelStudioTab>(props.initialTab ?? 'overview');
  // Keep an in-progress plan while building a dataset or visiting its pipeline.
  const [visitedOptimizer, setVisitedOptimizer] = useState(tab === 'optimize');
  const switchTo = (next: ModelStudioTab) => {
    if (next === 'optimize') setVisitedOptimizer(true);
    setTab(next);
  };
  const [traceId, setTraceId] = useState<string | null>(null);
  const [builtCount, setBuiltCount] = useState(0);

  const ctx: TabContext = {
    props,
    switchTo,
    traceId,
    datasetsVersion: (props.datasetsVersion ?? 0) + builtCount,
    goTo: (destination) => (props.onGoToTab ? props.onGoToTab(destination) : setTab(DESTINATION_TABS[destination])),
    openJourney: (id) => {
      setTraceId(id);
      setTab('timeline');
    },
    datasetBuilt: () => setBuiltCount((n) => n + 1),
  };
  const active = TABS.find((entry) => entry.id === tab) ?? TABS[0]!;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, height: '100%', background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <div
        role="tablist" aria-label={t('tabsAria')}
        style={{ display: 'flex', gap: 2, overflowX: 'auto', borderBottom: '1px solid var(--border-subtle)', padding: '0 clamp(8px, 2vw, 16px)', flexShrink: 0 }}
      >
        {TABS.map((entry) => {
          const selected = entry.id === tab;
          return (
            <button
              key={entry.id} type="button" role="tab" id={`ms-tab-${entry.id}`} aria-selected={selected} aria-controls="ms-tabpanel"
              tabIndex={selected ? 0 : -1} onClick={() => switchTo(entry.id)}
              style={{
                background: 'transparent', border: 'none', cursor: 'pointer', whiteSpace: 'nowrap', padding: '10px 12px', fontSize: '0.8rem',
                color: selected ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: selected ? 600 : 500,
                borderBottom: `2px solid ${selected ? 'var(--coral-bright)' : 'transparent'}`, marginBottom: -1,
              }}
            >
              {t(`tab.${entry.id}`)}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="ms-tabpanel" aria-labelledby={`ms-tab-${active.id}`} style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {visitedOptimizer && <div hidden={tab !== 'optimize'}>{TABS.find(entry => entry.id === 'optimize')!.render(ctx)}</div>}
        {tab !== 'optimize' && active.render(ctx)}
      </div>
    </div>
  );
}
