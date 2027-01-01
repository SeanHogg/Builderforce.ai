import { dropRun, getRunSnapshot, startRun, type BrainRunRequest, type BrainStreamFn } from '@seanhogg/builderforce-brain-embedded';
import { parseToolArgs } from '@builderforce/agent-loop/parse-tool-call';
import { measureWorkflow } from '@builderforce/agent-run/workflow-metrics';
import { BROWSER_WORKER_ENTRY, keepLatestImage, MAX_TOOL_ROUNDS, toolResultMessages,
  type BrowserToolHost, type ChatMessage, type ModelTurn, type ModelTurnCall, type WorkflowMeasure } from './workerMessages';

export interface WorkerPorts {
  stream?: BrainStreamFn;
  readWorkflow?: (key: string) => void;
  workspaceFiles?: BrainRunRequest['workspaceFiles'];
  decorateEvents?: BrainRunRequest['decorateEvents'];
}

type WorkerRequest = WorkerPorts & { role?: string; strict?: boolean; runKey?: string };

let sequence = 0;

/** Keep screenshot data out of the text transcript and attach only the newest image to the wire request. */
function wireMessages(rows: Parameters<BrainStreamFn>[0]['messages'], shots: Map<string, ChatMessage[]>): ChatMessage[] {
  const messages = rows.flatMap((row): ChatMessage[] => {
    const message = row as ChatMessage;
    if (message.role === 'tool' && message.tool_call_id) {
      return shots.get(message.tool_call_id) ?? [{ role: 'tool', tool_call_id: message.tool_call_id, content: row.content }];
    }
    return [message];
  });
  keepLatestImage(messages);
  return messages;
}

/** One dispatch owns one Brain run. The tab supplies only transport, local tools and the report destination. */
export async function runWithTools(
  turn: ((call: ModelTurnCall) => Promise<ModelTurn>) | undefined, host: BrowserToolHost, model: string, prompt: string,
  measure?: WorkflowMeasure, request: WorkerRequest = {},
): Promise<string> {
  const key = request.runKey ?? `browser-worker:local:${++sequence}`;
  const shots = new Map<string, ChatMessage[]>();
  let dispatchId: string | undefined;
  let count = 0;
  let answer = '';
  let failure: unknown;
  const timed = <T>(stage: 'kernel' | 'dispatch', fn: () => Promise<T>) => measureWorkflow(measure?.sink, {
    entryPoint: BROWSER_WORKER_ENTRY, ...measure?.scope, step: count,
    ...(stage === 'kernel' ? { operation: 'model_request' as const } : {}),
  }, stage, fn);
  const stream: BrainStreamFn = async (opts, handlers) => {
    const closing = count++ >= MAX_TOOL_ROUNDS;
    if (request.stream && !closing && shots.size === 0) return request.stream(opts, handlers);
    const messages = wireMessages(opts.messages, shots);
    if (closing) messages.push({ role: 'user', content: 'Answer now with what you have found; no more tools.' });
    if (request.stream) {
      const next = { ...opts, messages: messages as typeof opts.messages };
      if (closing) {
        delete next.tools;
        delete next.tool_choice;
      }
      const response = await request.stream(next, handlers);
      return closing ? { ...response, toolCalls: [], finishReason: 'stop' } : response;
    }
    if (!turn) throw new Error('No browser model transport');
    const reply = await timed('kernel', () => turn({
      model: opts.model ?? model, messages, ...(!closing && opts.tools ? { tools: opts.tools } : {}),
      temperature: opts.temperature, topP: opts.topP, maxTokens: opts.maxTokens, strict: opts.modelStrict, signal: opts.signal,
    }));
    const toolCalls = (closing ? [] : reply.toolCalls ?? []).map(c => ({ id: c.id, name: c.name, args: parseToolArgs(c.arguments).malformed ? '{}' : c.arguments }));
    return { text: reply.content ?? '', toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
  };
  try {
    await startRun(key, {
      entryPoint: 'web', opening: {}, resolvedSystemPrompt: request.role ?? '', userTurn: prompt,
      ...(request.stream && request.strict === false ? {} : { model, modelStrict: request.strict === true }),
      serverChatId: null,
      stream, tools: host.schemas(),
      ...(request.workspaceFiles ? { workspaceFiles: request.workspaceFiles } : {}),
      ...(request.decorateEvents ? { decorateEvents: request.decorateEvents } : {}),
      persistence: { sendMessages: async () => [] },
      onToolDispatching: call => { dispatchId = call.id; },
      runTool: async (name, args) => {
        const id = dispatchId;
        dispatchId = undefined;
        try {
          const result = await timed('dispatch', () => host.execute(name, args as Record<string, unknown>));
          if (id && result && typeof result === 'object' && 'imageDataUrl' in result) {
            const parts = toolResultMessages({ id, name, arguments: '' }, result);
            shots.set(id, parts);
            return JSON.parse(String(parts[0]!.content));
          }
          return result;
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
      afterSettle: settled => {
        answer = settled.answer;
        failure = settled.error;
        if (!failure && (settled.aborted || settled.kind === 'failed')) failure = new Error(answer || settled.kind);
      },
    });
    if (failure) throw failure;
    const snapshot = getRunSnapshot(key);
    if (snapshot.error) throw new Error(snapshot.error);
    return answer;
  } finally {
    request.readWorkflow?.(key);
    dropRun(key);
  }
}
