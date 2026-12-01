/**
 * The web IDE's model relay for an app's `ai` resources (contract §6): the page gateway asks, this
 * posts the body to the metered gateway through the app's one authenticated transport (the signed-in
 * session rides there, never in a process's environment) and yields the answer as it arrives.
 * Metering is the route's own `logUsage`; nothing is counted here.
 */
import type { AiForwardRequest, ApplicationSpec, HostRelay } from '@seanhogg/builderforce-webcontainers/app';
import { apiRequestStream } from '@/lib/apiClient';

/** The gateway's OpenAI-compatible completions route on the API origin (`createLlmRoutes` is mounted at `/llm`). */
export const CHAT_COMPLETIONS_PATH = '/llm/v1/chat/completions';

/** `app` is the dynamically loaded `@seanhogg/builderforce-webcontainers/app` (the run target already holds it), so this file adds no static import of the runtime. */
export function webHostRelay(app: { connectionSecretsUnfilled: HostRelay['connectionSecrets'] }, spec?: ApplicationSpec): HostRelay {
  let localInferenceBusy = false;
  async function* forwardAi(request: AiForwardRequest): AsyncGenerator<Uint8Array> {
    let body: { model?: unknown } | null;
    try {
      body = JSON.parse(new TextDecoder().decode(request.body));
    } catch {
      // error-logging: a non-JSON body names no local checkpoint; the gateway owns its validation and answers the guest.
      body = null;
    }
    if (typeof body?.model === 'string' && body.model.startsWith('local:training/')) {
      const serviceId = body.model.slice('local:training/'.length);
      if (!request.models?.includes(body.model) || !spec?.services.some(service => service.id === serviceId && service.type === 'training')) {
        throw new Error('The service has no grant for this local training checkpoint.');
      }
      if (localInferenceBusy) throw new Error('Local inference is already running for this application.');
      localInferenceBusy = true;
      try {
        const { runCheckpointInference } = await import('../training/checkpointInferenceWorker');
        yield* runCheckpointInference({ projectId: spec.projectId, serviceId }, body.model, request);
      } finally {
        localInferenceBusy = false;
      }
      return;
    }
    const response = await apiRequestStream(CHAT_COMPLETIONS_PATH, { method: 'POST', body: request.body as BodyInit, json: true });
    if (!response.ok || !response.body) throw new Error(`The model gateway answered ${response.status}.`);
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        yield value;
      }
    } finally {
      reader.releaseLock();
    }
  }
  return { forwardAi, connectionSecrets: app.connectionSecretsUnfilled };
}
