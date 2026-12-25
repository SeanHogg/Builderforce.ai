/**
 * The `call` / `callStream` pair of every vendor whose chat endpoint rides the shared
 * transports (`execute.ts`). A vendor declares WHERE one call goes (`connect`) and, when it is
 * not the plain OpenAI body, WHAT it sends (`body`); both methods are derived from that one
 * declaration, so the streamed and non-streamed requests cannot drift apart. A vendor without
 * SSE takes only `call`.
 */
import { forwardCallOpts, buildOpenAIChatBody, executeChatCompletion, executeChatCompletionStream, type ChatCallArgs } from './execute';
import type { ResponseParser, VendorCallParams } from './call';
import type { VendorId, VendorModule } from './module';

/** Where one call goes, unpacked from `params.apiKey` when that is a multi-field sentinel. */
export interface ChatConnection {
  endpoint: string;
  apiKey: string;
  /** The model to dispatch when the CONNECTION names it; default: the requested one. */
  model?: string;
  headers?: Record<string, string>;
}

interface ChatVendorWire {
  vendorId: VendorId;
  connect(params: VendorCallParams): ChatConnection;
  /** Request body. Default: the shared OpenAI chat body. */
  body?: (params: VendorCallParams) => Record<string, unknown>;
  /** Send an explicit `stream: false` on the non-streamed call. */
  sendsStreamFalse?: boolean;
  parseResponse?: ResponseParser;
}

export function chatVendorCalls(wire: ChatVendorWire): Required<Pick<VendorModule, 'call' | 'callStream'>> {
  const argsFor = (params: VendorCallParams): ChatCallArgs => {
    const connection = wire.connect(params);
    const model = connection.model ?? params.model;
    const body = (wire.body ?? buildOpenAIChatBody)({ ...params, model });
    return { vendorId: wire.vendorId, parseResponse: wire.parseResponse, ...connection, model, body, ...forwardCallOpts(params) };
  };
  return {
    async call(params) {
      const args = argsFor(params);
      return executeChatCompletion(wire.sendsStreamFalse ? { ...args, body: { ...args.body, stream: false } } : args);
    },
    async callStream(params) {
      return executeChatCompletionStream(argsFor(params));
    },
  };
}
