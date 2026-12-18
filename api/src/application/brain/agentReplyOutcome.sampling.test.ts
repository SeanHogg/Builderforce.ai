/**
 * The @-reply's Evermind regeneration samples as a `chat` turn (pipeline-bench D4, S3): the role table's chat row, the persona's
 * temperature outranking it — never a hard-coded value of its own.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE_SAMPLING } from '@builderforce/agent-run';

const h = vi.hoisted(() => ({ bodies: [] as Array<Record<string, unknown>> }));
vi.mock('./brainLlmCall', () => ({
  completeTraced: async (_db: unknown, _service: unknown, body: Record<string, unknown>) => {
    h.bodies.push(body);
    return { resolvedModel: 'other/model', response: { status: 200 } };
  },
}));
vi.mock('../llm/LlmProxyService', () => ({ readProxyChoice: async () => ({ content: 'a reply', toolCalls: [], finishReason: 'stop' }) }));
vi.mock('../llm/projectEvermind', () => ({
  getProjectEvermindHead: async () => ({ inferenceEnabled: true, version: 2, ref: 'head-2' }),
  recordEvermindServeOutcome: vi.fn(async () => undefined),
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.mock('../activity/activityLog', () => ({ recordActivity: vi.fn(), cloudAgentActor: vi.fn(), buildModelActivityMetadata: vi.fn() }));
vi.mock('./brainEvermindLearning', () => ({ learnFromPersistedTurns: vi.fn(async () => undefined) }));
vi.mock('./brainMessageStore', () => ({ appendRaw: vi.fn(async () => []) }));

import { regenerateOnEvermind } from './agentReplyOutcome';

const args = (replyTemp: number | undefined) => ({
  db: {} as never, env: {} as never, tenantId: 1, projectHint: 4, service: {} as never,
  convo: [{ role: 'system', content: 'You are Ada.' }], agentName: 'Ada', replyTemp, transcript: '', call: {} as never,
  s: { text: 'the capable answer' } as never,
});

beforeEach(() => { h.bodies.length = 0; });

describe('regenerateOnEvermind sampling', () => {
  it('regression: the Evermind regeneration sends the persona temperature as a chat turn', async () => {
    await regenerateOnEvermind(args(0.7));
    expect(h.bodies[0]).toMatchObject({ model: 'evermind/head-2', temperature: 0.7 });
  });

  it('regression: with no persona temperature it sends the role table\'s chat row, not a value of its own', async () => {
    await regenerateOnEvermind(args(undefined));
    expect(h.bodies[0]?.temperature).toBe(ROLE_SAMPLING.chat.temperature);
    expect(h.bodies[0]).not.toHaveProperty('top_p');
  });
});
