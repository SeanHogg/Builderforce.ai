import {
  createHostModelStream, NO_LOCAL_MODEL, streamChatCompletion,
  type BrainStreamFn, type BrainTransport,
} from '@seanhogg/builderforce-brain-embedded';
import { isServableLocalModel } from '@seanhogg/builderforce-local-inference';
import { redactDeep } from '@builderforce/secret-redaction';
import { reportWorldFreeHandoff, type WorldHandoffReason } from '../localFirst/worldFreeConsent';
import { browserPageEngines, refuseNetwork, webLocalSuccess } from './localFirst';

/** Screen the final serialized request only on handoff. Never silently alter a tool transcript. */
function shareable(body: RequestInit['body']): boolean {
  if (typeof body !== 'string') return false;
  const payload = JSON.parse(body) as Pick<Parameters<BrainStreamFn>[0], 'messages'>;
  if (payload.messages.some(({ content }) =>
    typeof content !== 'string' && content.some(part => part.type !== 'text'))) return false;
  return JSON.stringify(redactDeep(payload, { maxDepth: 32 })) === body;
}

/** A dedicated URL fails closed on old servers. A retry cannot repeat a funded attempt. */
function freeTransport(
  transport: BrainTransport, projectId: number, reason: WorldHandoffReason, allowed: () => boolean,
): BrainTransport {
  let sent = false;
  return {
    ...transport,
    defaultModel: undefined,
    async fetch(_input, init) {
      init.signal?.throwIfAborted();
      if (sent || !allowed() || globalThis.navigator?.onLine === false || !shareable(init.body)) return refuseNetwork();
      sent = true;
      reportWorldFreeHandoff(projectId, reason);
      const response = await (transport.fetch ?? fetch)(`${transport.baseUrl}/llm/v1/free/chat/completions`, {
        ...init, redirect: 'error',
      });
      if (response.ok && response.headers.get('x-builderforce-funding') !== 'free-only') {
        await response.body?.cancel();
        throw new Error(NO_LOCAL_MODEL);
      }
      return response;
    },
  };
}

/**
 * Keep the existing workload fit, tool capability check, learned local-success gate
 * and commit boundary. The sole remote leg is the project-authorized Free route.
 * No direct accounts, predictor federation or unbounded Hybrid stream are supplied.
 */
export function worldFreeStream(transport: BrainTransport, projectId: number, allowed: () => boolean): BrainStreamFn {
  return async (options, handlers) => {
    if (options.routingMode === 'byo_pool' || options.modelStrict) return refuseNetwork();
    if (options.metadata?.projectId != null && options.metadata.projectId !== projectId) return refuseNetwork();
    const engines = browserPageEngines();
    let reason: WorldHandoffReason = 'device-unavailable';
    const stream = createHostModelStream({
      mode: () => 'hybrid',
      localSuccess: webLocalSuccess,
      fetch: engines.fetch(refuseNetwork),
      async probes() {
        const probes = await engines.probe();
        if (probes.some(p => p.reachable && p.models.some(isServableLocalModel))) reason = 'workload';
        return probes;
      },
      onAttempt(record) {
        if (record.attempt.kind === 'local') reason = 'local-failure';
      },
      cloud: () => allowed() ? (call, sink) => streamChatCompletion({
        ...call,
        metadata: { ...call.metadata, projectId },
        transport: freeTransport(transport, projectId, reason, allowed),
      }, sink) : null,
    });
    // An internal retry may suggest a vendor. It cannot widen the submission's Auto grant.
    const { model: _model, byoVendors: _vendors, ...auto } = options;
    return stream(auto, handlers);
  };
}
