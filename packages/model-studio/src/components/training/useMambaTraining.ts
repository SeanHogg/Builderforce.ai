/**
 * The training panel's Mamba modes: memory training (advance the project's Mamba state
 * through sequences) and full-model Mamba training on the builderforce-memory engine.
 * Owns their inputs; the HOST constructs both engines (`host.engines`), and this disposes
 * them on unmount.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { MambaMemoryEngine, MambaModelConfig, MambaModelTrainer } from '../../host/engines';
import type { TrainingStep } from '../../engine/protocol';

/** Default Mamba full-model training config */
const DEFAULT_MAMBA_PROVIDER_CONFIG: MambaModelConfig = {
  dModel: 512,
  numLayers: 8,
  dState: 16,
  dConv: 4,
  expand: 2,
  wsla: false,
};

const MAMBA_LEARNING_RATE = 1e-4;

interface MambaTrainingDeps {
  projectId: string | number;
  epochs: number;
  appendLog: (message: string) => void;
  setTraining: (training: boolean) => void;
  onLossStep: (step: TrainingStep) => void;
}

export function useMambaTraining({ projectId, epochs, appendLog, setTraining, onLossStep }: MambaTrainingDeps) {
  const t = useStudioT('aiTraining');
  const { engines } = useStudioHost();
  const [providerConfig, setProviderConfig] = useState<MambaModelConfig>(DEFAULT_MAMBA_PROVIDER_CONFIG);
  const [trainCode, setTrainCode] = useState('');
  const [memorySequences, setMemorySequences] = useState('');
  const engineRef = useRef<MambaMemoryEngine | null>(null);
  const providerRef = useRef<MambaModelTrainer | null>(null);

  useEffect(() => () => {
    engineRef.current?.dispose();
    engineRef.current = null;
    providerRef.current?.dispose();
    providerRef.current = null;
  }, []);

  /** Memory Training — advance Mamba state through provided sequences */
  const trainMemory = useCallback(async () => {
    const sequences = memorySequences.split('\n').map((s) => s.trim()).filter(Boolean);
    if (sequences.length === 0) {
      appendLog(t('logNoSequences'));
      return;
    }
    setTraining(true);
    appendLog(t('logMemoryStart', { count: sequences.length }));
    try {
      const engine = await engines.mambaMemory(projectId);
      await engine.init();
      await engine.loadFromIndexedDB();
      engineRef.current = engine;
      await engine.trainMemory(sequences, (i, total) => {
        appendLog(t('logMemoryProcessed', { i, total, seq: sequences[i - 1]?.slice(0, 60) ?? '' }));
      });
      await engine.save();
      const snap = engine.getSnapshot();
      appendLog(t('logMemoryComplete', { step: snap.step, channels: snap.channels }));
    } catch (e) {
      appendLog(t('logMemoryFailed', { error: e instanceof Error ? e.message : t('errUnknown') }));
    } finally {
      setTraining(false);
    }
  }, [memorySequences, projectId, engines, appendLog, setTraining, t]);

  /** Mamba Full-Model Training — trains the actual Mamba model weights via the builderforce-memory engine */
  const trainMambaModel = useCallback(async () => {
    if (!trainCode.trim()) {
      appendLog(t('logNoCode'));
      return;
    }
    setTraining(true);
    appendLog(t('logMambaInit'));
    try {
      providerRef.current?.dispose();
      const provider = await engines.mambaModel(providerConfig);
      providerRef.current = provider;
      if (!provider.isReady()) {
        appendLog(t('logMambaFailInit', { reason: provider.failureReason() ?? t('errUnknown') }));
        return;
      }
      appendLog(t('logMambaReady', { epochs, wsla: providerConfig.wsla ? t('wslaModeSuffix') : '' }));
      const losses = await provider.train(trainCode, {
        learningRate: MAMBA_LEARNING_RATE,
        epochs,
        wsla: providerConfig.wsla,
        onEpochEnd: (epoch, loss) => {
          appendLog(t('logMambaEpoch', { epoch, loss: loss.toFixed(4) }));
          onLossStep({ epoch, step: epoch, loss, learningRate: MAMBA_LEARNING_RATE });
        },
      });
      appendLog(t('logMambaComplete', { loss: (losses[losses.length - 1] ?? 0).toFixed(4) }));
    } catch (e) {
      appendLog(t('logMambaFailed', { error: e instanceof Error ? e.message : t('errUnknown') }));
    } finally {
      setTraining(false);
    }
  }, [trainCode, providerConfig, epochs, engines, appendLog, setTraining, onLossStep, t]);

  return { providerConfig, setProviderConfig, trainCode, setTrainCode, memorySequences, setMemorySequences, trainMemory, trainMambaModel };
}

export type MambaTraining = ReturnType<typeof useMambaTraining>;
