/**
 * The behavior run, for whichever executor the target resolved to: `browser-webgpu` trains
 * here (any rung — LoRA, CPT, full) through {@link useBrowserLoRARun}; `notebook` creates the
 * job and downloads its Kaggle/Colab notebook. Both create the job through the ONE
 * {@link useTrainingJobSetup} call, and keep the panel's job list in step.
 */
import { useCallback, useRef, type Dispatch, type SetStateAction } from 'react';
import type { HuggingFaceTokenizerSpec } from '@seanhogg/builderforce-memory-engine';
import { useStudioHost, useStudioT, type StudioFiles } from '../../host/ModelStudioHost';
import type { NotebookOutput } from '../../client';
import type { ModelOption, TrainingConfig, TrainingJob } from '../../types';
import type { BrowserTrainedArtifact, TrainingDataMode, TrainingStep } from '../../engine/protocol';
import { useBrowserLoRARun } from './useBrowserLoRARun';
import type { TrainingJobBasics, TrainingJobSetup } from './useTrainingJobSetup';

/** Sequences per optimizer step the run aims for, through gradient accumulation. */
const TARGET_EFFECTIVE_BATCH_SIZE = 16;

interface BehaviorTrainingDeps {
  projectId: string | number;
  config: TrainingConfig;
  selectedModel: ModelOption | undefined;
  dataMode: TrainingDataMode;
  datasetId: string;
  localText: string;
  baseCheckpoint?: ArrayBuffer;
  tokenizerSpec?: HuggingFaceTokenizerSpec;
  setup: TrainingJobSetup;
  appendLog: (message: string) => void;
  setTraining: (training: boolean) => void;
  setJobs: Dispatch<SetStateAction<TrainingJob[]>>;
  setLossHistory: Dispatch<SetStateAction<TrainingStep[]>>;
  onArtifact: (artifact: BrowserTrainedArtifact) => void;
  onJobCompleted?: (job: TrainingJob) => void;
  onLocalArtifactCompleted?: (artifact: { filename: string; trainableParams: number }) => void;
}

/** A local-only run hands the person its file: the adapter for the LoRA rung, the trained `.evermind` otherwise. */
function saveLocalArtifact(files: StudioFiles, artifact: BrowserTrainedArtifact): void | Promise<void> {
  if (artifact.rung === 'lora') return files.saveBlob(new Blob([artifact.bytes], { type: 'application/x-safetensors' }), artifact.filename);
  return files.saveBlob(new Blob([artifact.evermindPackage], { type: 'application/octet-stream' }), artifact.filename);
}

export function useBehaviorTrainingRun(deps: BehaviorTrainingDeps) {
  const t = useStudioT('aiTraining');
  const { format: fmt, files, errorText } = useStudioHost();
  const { run: runBrowser, cancel: cancelBrowser, device, status } = useBrowserLoRARun();
  const activeJobId = useRef<string | null>(null);
  const { projectId, config, selectedModel, dataMode, datasetId, localText, baseCheckpoint, tokenizerSpec, setup, appendLog, setTraining, setJobs, setLossHistory, onArtifact, onJobCompleted, onLocalArtifactCompleted } = deps;

  const basics = useCallback((): TrainingJobBasics => ({
    projectId,
    datasetId: datasetId || undefined,
    baseModel: config.baseModel,
    loraRank: config.loraRank,
    epochs: config.epochs,
    batchSize: config.batchSize,
    learningRate: config.learningRate,
  }), [projectId, datasetId, config]);

  const patchJob = useCallback((jobId: string | undefined, patch: Partial<TrainingJob>) => {
    if (!jobId) return;
    setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, ...patch } : j)));
  }, [setJobs]);

  const start = useCallback(async () => {
    if (!config.baseModel || !setup.ready) return;
    if (setup.executor !== 'browser-webgpu') {
      appendLog(t('logUseNotebookAction'));
      return;
    }
    setTraining(true);
    setLossHistory([]);
    appendLog(t('logStartTraining', { model: selectedModel?.name ?? config.baseModel }));
    try {
      const job = dataMode === 'workspace' ? await setup.createJob(basics()) : null;
      activeJobId.current = job?.id ?? null;
      if (job) {
        setJobs((prev) => [job, ...prev]);
        appendLog(t('logJobCreated', { id: job.id }));
      } else {
        appendLog(t('logLocalOnlyMode'));
      }
      appendLog(t('logStartingBrowserTraining', { method: setup.method }));
      // Fallback examples used if no dataset is selected or download fails
      const fallbackExamples = dataMode === 'local-only'
        ? localText.split(/\n{2,}/).map((text) => text.trim()).filter(Boolean)
        : config.capabilityPrompt
          ? [`${config.capabilityPrompt} — example 1`, `${config.capabilityPrompt} — example 2`]
          : ['General coding task example'];
      await runBrowser({
        modelId: config.baseModel,
        jobId: job?.id,
        datasetId: dataMode === 'workspace' ? datasetId || undefined : undefined,
        dataMode,
        baseCheckpoint,
        tokenizerSpec,
        modelConfig: selectedModel?.modelConfig,
        onLog: appendLog,
        onStep: (step) => {
          setLossHistory((prev) => [...prev, step]);
          patchJob(job?.id, { current_epoch: step.epoch, current_loss: step.loss, status: 'running' });
        },
        onEpochEnd: (epoch, avgLoss) => appendLog(t('logEpochComplete', { epoch, loss: avgLoss.toFixed(4) })),
        onComplete: (artifactKey, artifactId) => {
          appendLog(t('logTrainingComplete', { key: artifactKey }));
          if (job) {
            setJobs((prev) => {
              // The stored artifact is the job's output (`output_artifact_id`), as the server records it;
              // the legacy `r2_artifact_key` is no longer written for a new artifact.
              const completedJob = { ...prev.find((j) => j.id === job.id)!, status: 'completed' as const, ...(artifactId ? { output_artifact_id: artifactId } : {}) };
              onJobCompleted?.(completedJob);
              return prev.map((j) => (j.id === job.id ? completedJob : j));
            });
          }
          setTraining(false);
        },
        onError: (err) => {
          appendLog(t('logTrainingError', { error: errorText(err) }));
          patchJob(job?.id, { status: 'failed', error_message: err.message });
          setTraining(false);
        },
        onArtifact: (artifact) => {
          onArtifact(artifact);
          if (dataMode === 'local-only') {
            void saveLocalArtifact(files, artifact);
            appendLog(t('logDownloaded', { filename: artifact.filename, params: fmt.number(artifact.trainableParams) }));
            onLocalArtifactCompleted?.({ filename: artifact.filename, trainableParams: artifact.trainableParams });
          }
        },
      }, {
        epochs: config.epochs,
        batchSize: config.batchSize,
        learningRate: config.learningRate,
        gradientAccumulationSteps: Math.max(1, Math.floor(TARGET_EFFECTIVE_BATCH_SIZE / config.batchSize)),
        precision: 'float16',
        loraConfig: { rank: config.loraRank, alpha: config.loraRank * 2, targetModules: ['q_proj', 'v_proj'] },
        method: setup.method,
      }, fallbackExamples);
    } catch (e) {
      appendLog(t('logStartFailed', { error: setup.describeFailure(e) }));
      setTraining(false);
    }
  }, [config, selectedModel, dataMode, datasetId, localText, baseCheckpoint, tokenizerSpec, setup, basics, runBrowser, appendLog, setTraining, setJobs, setLossHistory, patchJob, onArtifact, onJobCompleted, onLocalArtifactCompleted, t, fmt, files, errorText]);

  const stop = useCallback(() => {
    cancelBrowser();
    // The trainer records the cancelled job (with what it measured); the list follows it here.
    patchJob(activeJobId.current ?? undefined, { status: 'cancelled' });
    setTraining(false);
    appendLog(t('logStopped'));
  }, [cancelBrowser, patchJob, setTraining, appendLog, t]);

  const exportNotebook = useCallback(async (outputs: NotebookOutput[]) => {
    try {
      const job = await setup.exportNotebook(basics(), outputs);
      setJobs((prev) => [job, ...prev]);
      appendLog(t('logNotebookDownloaded', { id: job.id }));
    } catch (e) {
      appendLog(t('logNotebookFailed', { error: setup.describeFailure(e) }));
    }
  }, [setup, basics, setJobs, appendLog, t]);

  return { start, stop, exportNotebook, device, status };
}
