import type { AiForwardRequest } from '@seanhogg/builderforce-webcontainers/app';
import type { TrainingServiceRef } from './trainingServiceAdapter';

export interface CheckpointInferenceRequest { ref: TrainingServiceRef; model: string; request: AiForwardRequest }
export type CheckpointInferenceReply = { chunk: Uint8Array } | { done: true } | { error: string };

/** The host Worker owns the model, its IndexedDB read and the CPU time. Releasing the response cancels inference. */
export async function* runCheckpointInference(ref: TrainingServiceRef, model: string, request: AiForwardRequest) {
  const worker = new Worker(new URL('./checkpointCompletion.worker.ts', import.meta.url), { type: 'module' });
  try {
    const reader = new ReadableStream<Uint8Array>({
      start(controller) {
        worker.onerror = event => controller.error(new Error(event.message || 'Local inference worker failed.'));
        worker.onmessageerror = () => controller.error(new Error('Local inference worker returned an unreadable response.'));
        worker.onmessage = ({ data }: MessageEvent<CheckpointInferenceReply>) => {
          if ('error' in data) controller.error(new Error(data.error));
          else if ('done' in data) controller.close();
          else controller.enqueue(data.chunk);
        };
        worker.postMessage({ ref, model, request } satisfies CheckpointInferenceRequest);
      },
    }).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    worker.terminate();
  }
}

