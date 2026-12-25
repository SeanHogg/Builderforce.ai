/**
 * The AI Training panel: behavior (LoRA / CPT / full, in the browser or as a notebook), memory,
 * hybrid and Mamba training, the dataset and job lists, and publishing the trained package.
 * Host-agnostic: everything outside this package comes through `useStudioHost()`; the
 * browser-runtime Python training import is the host's `slots.PythonTrainingImport`.
 */
import { useState, useCallback, useEffect, useMemo } from 'react';
import { evaluateDatasetUse, normalizeClassifications, normalizeUsePolicy } from '@builderforce/creation-canvas-contract';
import { hasWebGpu } from '@seanhogg/builderforce-memory-engine/device';
import type { HuggingFaceTokenizerSpec } from '@seanhogg/builderforce-memory-engine';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import { SUPPORTED_MODELS, type TrainingConfig, type TrainingJob, type Dataset, type TrainingMode } from '../../types';
import type { PublishedEvermindResult } from '../../client';
import { canTrainInBrowser, type BrowserTrainedArtifact, type TrainingDataMode, type TrainingStep } from '../../engine/protocol';
import { browserRung } from '../../engine/browserRungs';
import { TrainingModeSelector } from './TrainingModeSelector';
import { MambaTrainingFields, MemorySequencesField } from './MambaMemoryFields';
import { BaseModelField } from './BaseModelField';
import { TrainMethodExecutorPicker } from './TrainMethodExecutorPicker';
import { TrainingDataFields } from './TrainingDataFields';
import { TrainingParamsGrid } from './TrainingParamsGrid';
import { TrainingRunControls } from './TrainingRunControls';
import { LossCurve } from './LossCurve';
import { PublishModelSection } from './PublishModelSection';
import { withLogLine } from './trainingLogLines';
import { TrainingLogView } from './TrainingLogView';
import { DatasetsTab, JobsTab } from './TrainingListsTabs';
import { useTrainingJobSetup } from './useTrainingJobSetup';
import { useMambaTraining } from './useMambaTraining';
import { useBehaviorTrainingRun } from './useBehaviorTrainingRun';
import { useJobEvaluation } from './useJobEvaluation';
import type { WarmStartNames } from './WarmStartBaseFields';

export interface AITrainingPanelProps {
  projectId: string | number;
  onLog?: (message: string) => void;
  onJobCompleted?: (job: TrainingJob) => void;
  initialDataMode?: TrainingDataMode;
  workspaceEnabled?: boolean;
  onLocalArtifactCompleted?: (artifact: { filename: string; trainableParams: number }) => void;
  onModelPublished?: (model: PublishedEvermindResult) => void;
  /**
   * Bump to re-read the dataset list. A corpus can now be registered from
   * OUTSIDE this panel — the Brain writing a `.jsonl` into the workspace
   * registers it — and a picker that only loads on mount would not show it until
   * the user navigated away and back.
   */
  datasetsVersion?: number;
}

type PanelTab = 'configure' | 'datasets' | 'jobs';

const DEFAULT_CONFIG: TrainingConfig = {
  baseModel: 'evermind-browser-500k',
  capabilityPrompt: '',
  loraRank: 8,
  epochs: 3,
  batchSize: 4,
  learningRate: 0.0002,
};

const TABS: ReadonlyArray<[PanelTab, string]> = [['configure', 'tabConfigure'], ['datasets', 'tabDatasets'], ['jobs', 'tabJobs']];

export function AITrainingPanel({ projectId, onLog, onJobCompleted, initialDataMode = 'workspace', workspaceEnabled = true, onLocalArtifactCompleted, onModelPublished, datasetsVersion = 0 }: AITrainingPanelProps) {
  const t = useStudioT('aiTraining');
  const { client, errorText, slots } = useStudioHost();
  const PythonTrainingImport = slots?.PythonTrainingImport;
  const [tab, setTab] = useState<PanelTab>('configure');
  const [trainingMode, setTrainingMode] = useState<TrainingMode>('behavior');
  const [config, setConfig] = useState<TrainingConfig>(DEFAULT_CONFIG);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [dataMode, setDataMode] = useState<TrainingDataMode>(initialDataMode);
  const [localTrainingText, setLocalTrainingText] = useState('');
  /** The latest trained artifact, with a counter so each one mounts a fresh publish section. */
  const [completed, setCompleted] = useState<{ artifact: BrowserTrainedArtifact; name: string; version: number } | null>(null);
  const [baseCheckpoint, setBaseCheckpoint] = useState<ArrayBuffer | undefined>();
  const [tokenizerSpec, setTokenizerSpec] = useState<HuggingFaceTokenizerSpec | undefined>();
  /** The chosen warm-start file names: panel state, so they survive the fields unmounting on a mode switch. */
  const [warmStartNames, setWarmStartNames] = useState<WarmStartNames>({ base: '', tokenizer: '' });
  /** Optional generation model — e.g. an OpenRouter model id; empty = gateway default pool. */
  const [genModel, setGenModel] = useState<string>('');
  const [logs, setLogs] = useState<string[]>([]);
  const [lossHistory, setLossHistory] = useState<TrainingStep[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isTraining, setIsTraining] = useState(false);
  const [webgpuHint] = useState(hasWebGpu);

  const selectedModel = SUPPORTED_MODELS.find(m => m.id === config.baseModel);
  const browserFits = selectedModel ? canTrainInBrowser(selectedModel.maxParams) : false;
  const setup = useTrainingJobSetup({ browserFits });

  const appendLog = useCallback((msg: string) => {
    setLogs(prev => withLogLine(prev, msg));
    onLog?.(msg);
  }, [onLog]);
  const addLossStep = useCallback((step: TrainingStep) => setLossHistory(prev => [...prev, step]), []);
  const showArtifact = useCallback((artifact: BrowserTrainedArtifact, model: string) => {
    setCompleted(prev => ({ artifact, name: t('adapterName', { model }), version: (prev?.version ?? 0) + 1 }));
  }, [t]);

  /**
   * Whether the SELECTED corpus may lawfully be trained on.
   *
   * The server refuses this too (`POST /api/ide/training` → 403), and that is what makes
   * the rule true. This asks the same question with the same evaluator so the answer is
   * visible BEFORE the button rather than after it: a governance refusal discovered by
   * pressing Start reads as a bug, and the thing a person has to go and fix — the policy
   * on the canvas card the corpus came from — is not named anywhere in an HTTP error.
   */
  const corpusGate = useMemo(() => {
    const dataset = datasets.find(d => d.id === selectedDatasetId);
    if (!dataset) return null;
    return evaluateDatasetUse('training', normalizeClassifications(dataset.classifications), normalizeUsePolicy(dataset.use_policy));
  }, [datasets, selectedDatasetId]);
  const corpusRefused = dataMode === 'workspace' && !!corpusGate && !corpusGate.allowed;

  const mamba = useMambaTraining({ projectId, epochs: config.epochs, appendLog, setTraining: setIsTraining, onLossStep: addLossStep });
  const behavior = useBehaviorTrainingRun({
    projectId, config, selectedModel, dataMode, datasetId: selectedDatasetId, localText: localTrainingText, baseCheckpoint, tokenizerSpec, setup,
    appendLog, setTraining: setIsTraining, setJobs, setLossHistory,
    onArtifact: (artifact) => showArtifact(artifact, selectedModel?.name ?? config.baseModel),
    onJobCompleted, onLocalArtifactCompleted,
  });
  const evaluateJob = useJobEvaluation(appendLog);
  /** What the training worker actually acquired once a run has started; the main-thread probe before that. */
  const webgpuAvailable = behavior.device ? behavior.device === 'webgpu' : webgpuHint;

  // Load datasets and jobs when the panel opens. A failure is reported in the panel log
  // (setLogs, not appendLog, so a caller's inline onLog never re-triggers the load).
  useEffect(() => {
    if (!workspaceEnabled) return;
    const report = (key: 'logDatasetsLoadFailed' | 'logJobsLoadFailed') => (error: unknown) => setLogs(prev => withLogLine(prev, t(key, { error: errorText(error) })));
    client.listDatasets(projectId).then(setDatasets).catch(report('logDatasetsLoadFailed'));
    client.listTrainingJobs(projectId).then(setJobs).catch(report('logJobsLoadFailed'));
  }, [client, projectId, workspaceEnabled, datasetsVersion, errorText, t]);

  const handleGenerateDataset = useCallback(async () => {
    if (!config.capabilityPrompt.trim()) return;
    setIsGenerating(true);
    appendLog(t('logGenerating', { prompt: config.capabilityPrompt }));
    try {
      const dataset = await client.generateDataset(
        projectId,
        config.capabilityPrompt,
        t('datasetDescription', { prompt: config.capabilityPrompt }),
        (chunk) => appendLog(`  ${chunk}`),
        genModel.trim() || undefined
      );
      appendLog(t('logDatasetReady', { count: dataset.example_count, id: dataset.id }));
      setDatasets(prev => [dataset, ...prev]);
      setSelectedDatasetId(dataset.id);
    } catch (e) {
      // Through the host's errorText: a role refusal reads as the app's role sentence, never "datasetGenerationFailed (403)".
      appendLog(t('logDatasetFailed', { error: errorText(e) || t('errUnknown') }));
    } finally {
      setIsGenerating(false);
    }
  }, [client, config.capabilityPrompt, projectId, appendLog, genModel, t, errorText]);

  /** Hybrid Training — memory pass first, then the behavior pass */
  const handleHybridTraining = useCallback(async () => {
    await mamba.trainMemory();
    await behavior.start();
  }, [mamba, behavior]);

  const behaviorish = trainingMode === 'behavior' || trainingMode === 'hybrid';
  const runBlocked = trainingMode === 'mamba' ? !mamba.trainCode.trim()
    : trainingMode === 'memory' ? !mamba.memorySequences.trim()
      : isGenerating || (trainingMode === 'behavior' && (corpusRefused || !setup.ready || (dataMode === 'local-only' && !localTrainingText.trim()) || (!!baseCheckpoint !== !!tokenizerSpec)));
  const runMode = { mamba: mamba.trainMambaModel, memory: mamba.trainMemory, hybrid: handleHybridTraining, behavior: behavior.start }[trainingMode];

  return (
    <div className="h-full flex flex-col text-sm" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      {/* Header */}
      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <h2 className="font-semibold flex items-center gap-1" style={{ color: 'var(--text-primary)' }}>
          {t('title')}
        </h2>
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
          <span className="w-2 h-2 rounded-full" style={{ background: webgpuAvailable ? 'var(--success)' : 'var(--warning)' }} />
          <span>{webgpuAvailable ? 'WebGPU' : 'CPU'}</span>
          {webgpuHint && (
            <>
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--purple-bright)' }} />
              <span>{'Mamba'}</span>
            </>
          )}
        </div>
      </div>

      {/* Tabs — theme-aware so readable in light mode */}
      <div className="flex" role="tablist" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        {TABS.map(([tabId, label]) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={tab === tabId}
            onClick={() => setTab(tabId)}
            style={{
              padding: '6px 12px',
              fontSize: '0.75rem',
              background: tab === tabId ? 'var(--bg-elevated)' : 'transparent',
              color: tab === tabId ? 'var(--text-primary)' : 'var(--text-secondary)',
              border: 'none',
              borderTop: tab === tabId ? '2px solid var(--coral-bright)' : '2px solid transparent',
              cursor: 'pointer',
              fontFamily: 'var(--font-display)',
            }}
          >
            {t(label)}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto">
        {tab === 'configure' && (
          <div className="p-3 space-y-3">
            <TrainingModeSelector mode={trainingMode} onMode={setTrainingMode} />
            {trainingMode === 'mamba' && <MambaTrainingFields mamba={mamba} epochs={config.epochs} onEpochs={(epochs) => setConfig(c => ({ ...c, epochs }))} />}
            {(trainingMode === 'memory' || trainingMode === 'hybrid') && <MemorySequencesField mamba={mamba} />}

            {behaviorish && (
              <>
                <TrainMethodExecutorPicker setup={setup} />
                {(setup.executor === 'browser-webgpu' || !browserFits) && (
                  <BaseModelField
                    baseModel={config.baseModel}
                    onBaseModel={(baseModel) => setConfig(c => ({ ...c, baseModel }))}
                    browserFits={browserFits}
                    webgpu={webgpuAvailable}
                    baseCheckpoint={baseCheckpoint}
                    tokenizerSpec={tokenizerSpec}
                    warmStartNames={warmStartNames}
                    onWarmStartNames={setWarmStartNames}
                    onBaseCheckpoint={setBaseCheckpoint}
                    onTokenizerSpec={setTokenizerSpec}
                    onTokenizerError={() => appendLog(t('logTokenizerParseFailed'))}
                  />
                )}
                <label className="ui-field">
                  <span className="ui-field__label">{t('capabilityPrompt')}</span>
                  <textarea
                    value={config.capabilityPrompt}
                    onChange={e => setConfig(c => ({ ...c, capabilityPrompt: e.target.value }))}
                    placeholder={t('capabilityPlaceholder')}
                    className="ui-input ui-textarea text-xs"
                    rows={3}
                  />
                </label>
                <TrainingDataFields
                  dataMode={dataMode}
                  onDataMode={setDataMode}
                  workspaceEnabled={workspaceEnabled}
                  localText={localTrainingText}
                  onLocalText={setLocalTrainingText}
                  datasets={datasets}
                  datasetId={selectedDatasetId}
                  onDatasetId={setSelectedDatasetId}
                  corpusGate={corpusGate}
                  genModel={genModel}
                  onGenModel={setGenModel}
                  canGenerate={!!config.capabilityPrompt.trim()}
                  isGenerating={isGenerating}
                  onGenerate={() => void handleGenerateDataset()}
                />
                <TrainingParamsGrid config={config} onConfig={setConfig} showRank={browserRung(setup.method).trainable === 'adapter'} />
              </>
            )}

            <TrainingRunControls
              mode={trainingMode}
              isTraining={isTraining}
              blocked={runBlocked}
              notebook={setup.executor === 'notebook'}
              notebookNeedsWorkspace={dataMode !== 'workspace'}
              createsJob={behaviorish && dataMode === 'workspace'}
              status={behavior.status}
              onRun={() => void runMode()}
              onStop={behavior.stop}
              onExportNotebook={behavior.exportNotebook}
            />

            <LossCurve history={lossHistory} />

            {PythonTrainingImport && (
              <PythonTrainingImport projectId={projectId} baseCheckpoint={baseCheckpoint} tokenizerSpec={tokenizerSpec} baseModelId={config.baseModel} onArtifact={(artifact, serviceId) => {
                showArtifact(artifact, serviceId); appendLog(t('pythonTrainingLoaded', { service: serviceId }));
              }} />
            )}

            {completed && (
              <PublishModelSection
                key={completed.version}
                artifact={completed.artifact}
                defaultName={completed.name}
                datasetId={selectedDatasetId}
                baseModel={config.baseModel}
                appendLog={appendLog}
                onModelPublished={onModelPublished}
              />
            )}

            <TrainingLogView logs={logs} />
          </div>
        )}

        {tab === 'datasets' && <DatasetsTab datasets={datasets} />}
        {tab === 'jobs' && <JobsTab jobs={jobs} onEvaluate={(jobId) => void evaluateJob(jobId)} />}
      </div>
    </div>
  );
}
