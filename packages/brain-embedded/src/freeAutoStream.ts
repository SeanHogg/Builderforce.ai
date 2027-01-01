import { isServableLocalModel } from '@seanhogg/builderforce-local-inference';
import { redactDeep } from '@builderforce/secret-redaction';
import { NO_LOCAL_MODEL } from './chatError';
import { createHostModelStream, type HostModelStreamInput } from './hostModelStream';
import { streamChatCompletion, type BrainTransport } from './streamChatCompletion';
import type { BrainStreamFn } from './brainRunStore';

export type FreeHandoffReason = 'device-unavailable' | 'workload' | 'local-failure';

interface FreeAutoInput extends Pick<HostModelStreamInput, 'localSuccess' | 'localSuccessTuning' | 'onAttempt'> {
  probes: NonNullable<HostModelStreamInput['probes']>;
  fetch: NonNullable<HostModelStreamInput['fetch']>;
  transport: BrainTransport;
  projectId?: number;
  allowed: () => boolean;
  onSend: (reason: FreeHandoffReason) => void;
}

async function refuseNetwork(): Promise<never> {
  throw new Error(NO_LOCAL_MODEL);
}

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
  transport: BrainTransport, allowed: () => boolean, onSend: () => void,
): BrainTransport {
  let sent = false;
  return {
    ...transport,
    defaultModel: undefined,
    async fetch(_input, init) {
      init.signal?.throwIfAborted();
      if (sent || !allowed() || globalThis.navigator?.onLine === false || !shareable(init.body)) return refuseNetwork();
      sent = true;
      onSend();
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

/** Reuse the host workload, learned fit and output commit gates without accounts,
 * predictor federation, or any unrestricted Hybrid fallback. */
export function createFreeAutoStream(input: FreeAutoInput): BrainStreamFn {
  const { projectId, transport, allowed } = input;
  return async (options, handlers) => {
    if (options.routingMode === 'byo_pool' || options.modelStrict) return refuseNetwork();
    if (projectId != null && options.metadata?.projectId != null && options.metadata.projectId !== projectId) return refuseNetwork();
    let reason: FreeHandoffReason = 'device-unavailable';
    const stream = createHostModelStream({
      mode: () => 'hybrid',
      localSuccess: input.localSuccess,
      localSuccessTuning: input.localSuccessTuning,
      fetch: input.fetch,
      async probes() {
        const probes = await input.probes();
        if (probes.some(p => p.reachable && p.models.some(isServableLocalModel))) reason = 'workload';
        return probes;
      },
      onAttempt(record) {
        if (record.attempt.kind === 'local') reason = 'local-failure';
        input.onAttempt?.(record);
      },
      cloud: () => allowed() ? (call, sink) => streamChatCompletion({
        ...call,
        ...(projectId == null ? {} : { metadata: { ...call.metadata, projectId } }),
        transport: freeTransport(transport, allowed, () => input.onSend(reason)),
      }, sink) : null,
    });
    // A retry's suggestion cannot widen the Auto grant.
    const { model: _model, byoVendors: _vendors, ...auto } = options;
    return stream(auto, handlers);
  };
}
