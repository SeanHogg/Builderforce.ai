/**
 * Concrete BrowserRuntimeTransport backed by the BuilderForce API.
 *
 *  - claim()     → POST /api/agent-runtime/claim
 *  - callModel() → the shared Web model stream for prose and coding
 *  - report()    → POST /api/agent-runtime/:id/result   (drives autonomous advance)
 *
 * The HTTP primitive is injected (defaults to the app's authenticated apiRequest)
 * so this is unit-testable with a fake — and so the same transport works in a
 * in-browser runtime or a plain tab.
 */
import { resolveBrainStream, type BrainStreamFn } from '@seanhogg/builderforce-brain-embedded';
import { apiRequest } from '../apiClient';
import type { BrowserRuntimeTransport, ClaimedDispatch, ModelCall } from './runner';
import type { ToolCall } from './workerMessages';

type RequestFn = <T>(path: string, opts?: { method?: string; body?: string; headers?: Record<string, string> }) => Promise<T>;

interface ClaimResponse {
  dispatch:
    | {
        dispatchId: string;
        claimToken: string;
        role: string;
        model: string | null;
        input: string | null;
        taskId: number | null;
        ticketRunId: string;
        repo?: { repoId: string; defaultBranch: string | null } | null;
      }
    | null;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }>;
    };
  }>;
}

/** A completion's tool calls, as the tool loop reads them (malformed entries dropped). */
export function toolCallsOf(res: ChatCompletionResponse): ToolCall[] {
  return (res.choices?.[0]?.message?.tool_calls ?? [])
    .filter((c) => typeof c.function?.name === 'string')
    .map((c, i) => ({ id: c.id ?? `call_${i}`, name: c.function!.name!, arguments: c.function?.arguments ?? '{}' }));
}

const browserStream: BrainStreamFn = async (options, handlers) => {
  const { brainConfig } = await import('@/lib/brain/runtime');
  return resolveBrainStream(brainConfig)(options, handlers);
};

async function completeText(stream: BrainStreamFn, call: ModelCall): Promise<string> {
  const result = await stream({
    messages: [{ role: 'user', content: call.prompt }],
    ...(call.auto ? {} : { model: call.model, modelStrict: true }),
  });
  if (!result.text.trim() || result.toolCalls.length || result.finishReason === 'length') {
    throw new Error('Incomplete browser model completion.');
  }
  return result.text;
}

/** An isolated HTTP client must never open the signed-in page's stream. */
export function createBrowserAgentTransport({
  request: client, stream = client ? undefined : browserStream,
}: { request?: RequestFn; stream?: BrainStreamFn } = {}): BrowserRuntimeTransport {
  const request: RequestFn = client ?? ((path, opts) => apiRequest(path, opts));

  return {
    async claim(): Promise<ClaimedDispatch | null> {
      const res = await request<ClaimResponse>('/api/agent-runtime/claim', { method: 'POST', body: '{}' });
      if (!res.dispatch) return null;
      return {
        dispatchId: res.dispatch.dispatchId,
        model: res.dispatch.model,
        role: res.dispatch.role,
        input: res.dispatch.input,
        taskId: res.dispatch.taskId,
        repo: res.dispatch.repo ?? null,
      };
    },

    async callModel(call: ModelCall): Promise<string> {
      if (stream) return completeText(stream, call);
      const res = await request<ChatCompletionResponse>('/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: call.model,
          messages: [{ role: 'user', content: call.prompt }],
        }),
      });
      const content = res.choices?.[0]?.message?.content;
      if (typeof content !== 'string') {
        throw new Error('Gateway returned no completion content.');
      }
      return content;
    },

    stream,

    async report(dispatchId, result): Promise<void> {
      await request(`/api/agent-runtime/${encodeURIComponent(dispatchId)}/result`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result),
      });
    },

    async openPullRequest(dispatchId, pr): Promise<{ url: string; number: number } | null> {
      try {
        const res = await request<{ url?: string; number?: number }>(
          `/api/agent-runtime/${encodeURIComponent(dispatchId)}/pull-request`,
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pr) },
        );
        if (typeof res.url === 'string' && typeof res.number === 'number') {
          return { url: res.url, number: res.number };
        }
        return null;
      } catch {
        // Provider unsupported / PR step failed — the branch is pushed regardless,
        // so don't fail the whole dispatch; the summary notes the branch.
        return null;
      }
    },
  };
}
