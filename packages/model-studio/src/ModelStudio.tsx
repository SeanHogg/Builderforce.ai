/**
 * The ONE Model Studio (docs/specs/own-model.md §5, UP-G006): every Own Model surface behind one
 * tab strip, mounted the same way by the web workspace and the VS Code webview (and so Synapse).
 * The tabs are registry data (`TABS`), each an icon, a label key and a render; the container holds only
 * which tab is open and which journey the timeline shows.
 *
 * `local` mounts it with no account and no project: the tabs whose work runs wholly on this
 * computer (an entry's `local` render), over the same engines. Training your own model never needs a login.
 */
import { useState, type ReactNode } from 'react';
import { IconBar } from '@builderforce/design-system/react';
import type { PublishedEvermindResult } from './client';
import type { StudioEngines } from './host/engines';
import { useStudioHost, useStudioT } from './host/ModelStudioHost';
import type { StudioProjectFile, TrainingJob } from './types';
import { ContainerPanel } from './components/optimization/ContainerPanel';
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
  /** No account or project: only what runs on this computer. */
  local?: boolean;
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

interface TabEntry {
  id: ModelStudioTab;
  icon: string;
  render(ctx: TabContext): ReactNode;
  /** The tab without an account, when its work runs wholly on this computer; absent otherwise. */
  local?(ctx: TabContext, engines: StudioEngines): ReactNode;
  /** A host engine the local tab cannot do without. */
  localEngine?: keyof StudioEngines;
}

const TABS: readonly TabEntry[] = [
  { id: 'overview', icon: 'home', render: (c) => <FinetuneStudioPanel projectId={c.props.projectId} files={c.props.files} onOpenFile={c.props.onOpenFile} onGoToTab={c.goTo} /> },
  {
    id: 'train', icon: 'activity',
    render: (c) => (
      <AITrainingPanel
        projectId={c.props.projectId} onLog={c.props.onLog} onJobCompleted={c.props.onJobCompleted}
        onModelPublished={c.props.onModelPublished} datasetsVersion={c.datasetsVersion}
      />
    ),
    local: (c) => <AITrainingPanel projectId={c.props.projectId} onLog={c.props.onLog} workspaceEnabled={false} initialDataMode="local-only" />,
  },
  { id: 'datasets', icon: 'database', render: (c) => <BuildDatasetPanel projectId={c.props.projectId} onBuilt={c.datasetBuilt} onOpenJourney={c.openJourney} /> },
  {
    id: 'optimize', icon: 'zap', render: (c) => (
      <OptimizationPanel key={c.props.projectId} projectId={c.props.projectId} datasetsVersion={c.datasetsVersion}
        openDatasets={() => c.switchTo('datasets')} openModels={() => c.switchTo('models')} openExport={() => c.switchTo('export')} openJourney={c.openJourney} />
    ),
    localEngine: 'runContainerTraining',
    local: (c, engines) => engines.runContainerTraining && <ContainerPanel projectId={c.props.projectId} run={engines.runContainerTraining} />,
  },
  { id: 'models', icon: 'brain', render: (c) => <MyModelsList onOpenJourney={c.openJourney} /> },
  { id: 'evaluate', icon: 'target', render: () => <BenchmarkPanel />, local: () => <BenchmarkPanel local /> },
  { id: 'export', icon: 'download', render: () => <ModelExportPanel /> },
  { id: 'timeline', icon: 'clock', render: (c) => <PipelineTimeline traceId={c.traceId} projectId={c.props.projectId} /> },
];

export function ModelStudio(props: ModelStudioProps) {
  const t = useStudioT('modelStudio');
  const { engines } = useStudioHost();
  const { local } = props;
  const entries = local ? TABS.filter((entry) => entry.local && (!entry.localEngine || engines[entry.localEngine])) : TABS;
  const wanted = props.initialTab ?? 'overview';
  const [tab, setTab] = useState<ModelStudioTab>(entries.some((entry) => entry.id === wanted) ? wanted : entries[0]!.id);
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
  const active = entries.find((entry) => entry.id === tab) ?? entries[0]!;
  const optimizer = entries.find((entry) => entry.id === 'optimize');
  const panel = (entry: TabEntry) => (local ? entry.local!(ctx, engines) : entry.render(ctx));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, height: '100%', background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <div style={{ borderBottom: '1px solid var(--border-subtle)', padding: '6px clamp(8px, 2vw, 16px)', flexShrink: 0 }}>
        {/* `manual`: a tab loads its panel's data, so an arrow key only moves focus. */}
        <IconBar
          label={t('tabsAria')} value={tab} manual onPick={(id) => switchTo(id as ModelStudioTab)}
          items={entries.map(({ id, icon }) => ({ id, icon, label: t(`tab.${id}`), domId: `ms-tab-${id}`, controls: 'ms-tabpanel' }))}
        />
        {local && <p style={{ margin: '6px 0 0', fontSize: '0.76rem', lineHeight: 1.5, color: 'var(--text-secondary)' }}>{t('local.note')}</p>}
      </div>
      <div role="tabpanel" id="ms-tabpanel" aria-labelledby={`ms-tab-${active.id}`} style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {visitedOptimizer && optimizer && <div hidden={tab !== 'optimize'}>{panel(optimizer)}</div>}
        {tab !== 'optimize' && panel(active)}
      </div>
    </div>
  );
}
