/**
 * The @-reply's sampling (pipeline-bench D4, S3): the persona's temperature samples the reply's `chat` turns only; every other
 * role the run asks in keeps the ONE role table. The REAL agent runs; fakes sit only at the gateway and the catalog call.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ASK_USER_TOOL_SPEC } from '@builderforce/agent-loop';
import { samplingFor } from '@builderforce/agent-run';

const h = vi.hoisted(() => ({
  script: [] as Array<{ content: string; toolCalls?: Array<{ id: string; name: string; args: Record<string, unknown> }> }>,
  turn: 0,
  requests: [] as Array<Record<string, unknown>>,
}));
vi.mock('./brainLlmCall', () => ({
  completeTraced: async (_db: unknown, _service: unknown, body: Record<string, unknown>) => {
    h.requests.push(body);
    return { resolvedModel: 'reply-model', resolvedVendor: 'v', byoFunded: false, response: { status: 200 }, script: h.script[Math.min(h.turn++, h.script.length - 1)] };
  },
}));
vi.mock('../llm/LlmProxyService', () => ({
  readProxyChoice: async (r: { script: { content: string; toolCalls?: Array<{ id: string; name: string; args: Record<string, unknown> }> } }) => ({
    message: null, finishReason: 'stop', content: r.script.content,
    toolCalls: (r.script.toolCalls ?? []).map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })),
  }),
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.mock('../llm/builtinMcpService', () => ({ callBuiltinTool: vi.fn(async () => ({ tasks: [] })) }));
vi.mock('../llm/codingFallbackSurface', () => ({ codingFallbackSurface: () => null }));
vi.mock('../llm/gatewaySummarizer', () => ({ buildGatewaySummarizer: () => async () => null }));
vi.mock('../runtime/cloudAgent/routing', () => ({ requestedReviewModel: () => undefined }));
vi.mock('../runtime/cloudAgent/runEndMemory', () => ({ commitRunMemory: vi.fn(async () => true), recordRunVerifyEvents: vi.fn() }));

import { runAgentReply, type AgentReplyRunInput } from './agentReplyRun';

const TOOL = 'builtin_tasks_list';
const input = (replyTemp: number | undefined): AgentReplyRunInput => ({
  db: {} as never, env: {} as never, tenantId: 1, userId: 'u1', chatId: 9, agentRef: 'ref-7', agentName: 'Ada',
  service: {} as never,
  convo: [{ role: 'system', content: 'You are Ada.' }, { role: 'user', content: 'Conversation so far:\n\nUser: list my tasks' }],
  toolset: {
    tools: [{ type: 'function', function: { name: TOOL, description: 'list', parameters: { type: 'object', properties: {} } } }, ASK_USER_TOOL_SPEC],
    nameToTool: new Map([[TOOL, 'tasks.list']]), nameFor: () => TOOL,
  } as never,
  userRequest: 'list my tasks', replyTemp, pinnedModel: undefined, byoVendors: new Set<string>(),
  plan: { effectivePlan: 'free', premiumOverride: false }, call: {} as never,
});

beforeEach(() => { h.turn = 0; h.requests.length = 0; });

describe('runAgentReply sampling', () => {
  it('regression: the persona temperature samples chat turns only; every other role the reply asks in keeps the table', async () => {
    h.script = [{ content: '', toolCalls: [{ id: 't1', name: TOOL, args: {} }] }, { content: 'You have no tasks.' }];
    await runAgentReply(input(0.9));
    expect(h.requests.length).toBeGreaterThan(0);
    for (const request of h.requests) {
      const role = typeof request.role === 'string' ? request.role : 'chat';
      expect(request.temperature).toBe(role === 'chat' ? 0.9 : samplingFor(role).temperature);
    }
  });

  it('with no persona temperature every turn is sampled from the table', async () => {
    h.script = [{ content: 'Done.' }];
    await runAgentReply(input(undefined));
    for (const request of h.requests) {
      const role = typeof request.role === 'string' ? request.role : 'chat';
      expect(request.temperature).toBe(samplingFor(role).temperature);
    }
  });
});
