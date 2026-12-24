import { useCallback, useEffect, useRef, useState } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import { createBrowserLoRATrainer, type BrowserLoRATrainerOptions, type BrowserLoRATraining } from '../../engine/browserLoRATrainer';
import type { TrainingDevice, TrainingParams, TrainingProgress } from '../../engine/protocol';

/** Progress is shown live in a status line; the log gets a line at most this often. */
const PROGRESS_LOG_INTERVAL_MS = 5000;

type RunOptions = Omit<BrowserLoRATrainerOptions, 'onReady' | 'onProgress' | 'workerFactory' | 'client'>;

/**
 * The panel's handle on browser LoRA training: owns the trainer for one run at
 * a time, disposes it on unmount, and turns worker progress into a localized
 * status line plus an occasional log line. `device` is what the training
 * worker actually acquired (null until a run has started one). The worker comes
 * from the HOST (`host.engines.trainingWorker`), the API calls from `host.client`.
 */
export function useBrowserLoRARun() {
  const t = useStudioT('aiTraining');
  const { client, engines, format: fmt } = useStudioHost();
  const trainerRef = useRef<BrowserLoRATraining | null>(null);
  const lastLogAt = useRef(0);
  const [device, setDevice] = useState<TrainingDevice | null>(null);
  const [progress, setProgress] = useState<TrainingProgress | null>(null);

  useEffect(() => () => {
    trainerRef.current?.dispose();
    trainerRef.current = null;
  }, []);

  const describe = useCallback((p: TrainingProgress) => t('trainingProgressStatus', {
    step: p.step,
    loss: p.loss.toFixed(4),
    tokensPerSecond: fmt.number(Math.round(p.tokensPerSecond)),
  }), [t, fmt]);

  const run = useCallback(async (options: RunOptions, params: TrainingParams, examples: string[]) => {
    setProgress(null);
    lastLogAt.current = 0;
    const trainer = createBrowserLoRATrainer({
      ...options,
      client,
      workerFactory: engines.trainingWorker,
      onReady: (acquired) => setDevice(acquired),
      onProgress: (p) => {
        setProgress(p);
        const now = Date.now();
        if (now - lastLogAt.current < PROGRESS_LOG_INTERVAL_MS) return;
        lastLogAt.current = now;
        options.onLog(describe(p));
      },
    });
    trainerRef.current = trainer;
    try {
      await trainer.init();
      await trainer.train(params, examples);
    } finally {
      // Only clear the slot if a newer run has not taken it.
      if (trainerRef.current === trainer) trainerRef.current = null;
      setProgress(null);
    }
  }, [client, engines, describe]);

  const cancel = useCallback(() => trainerRef.current?.cancel(), []);

  return { run, cancel, device, status: progress ? describe(progress) : null };
}
