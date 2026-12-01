import { checkpointCompletion } from './checkpointCompletion';
import type { CheckpointInferenceRequest, CheckpointInferenceReply } from './checkpointInferenceWorker';

self.onmessage = async ({ data }: MessageEvent<CheckpointInferenceRequest>) => {
  const send = (reply: CheckpointInferenceReply) => self.postMessage(reply);
  try {
    for await (const chunk of checkpointCompletion(data.ref, data.model, data.request)) send({ chunk });
    send({ done: true });
  } catch (error) {
    send({ error: error instanceof Error ? error.message : String(error) });
  }
};

