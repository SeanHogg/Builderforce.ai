/**
 * regression (MEM-G124): a retried fact write carries an `Idempotency-Key`, and the
 * route answers the retry from the first response through the shared `idempotentReplay`
 * middleware — the knowledge write (and the facts-version bump it makes) runs once.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IdempotencyStore, StoredIdempotentResponse } from '../../application/shared/idempotentReplay';

const TENANT = 8;
const mocks = vi.hoisted(() => ({
  owned: vi.fn(), write: vi.fn(), rows: new Map<string, unknown>(),
}));

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', TENANT); c.set('userId', 'u1'); await next(); },
}));
vi.mock('../../infrastructure/auth/agentHostAuth', () => ({ resolveHostAuth: vi.fn() }));
vi.mock('../../infrastructure/auth/segmentResolver', () => ({ resolveSegment: async () => 'seg-1' }));
vi.mock('../../application/project/projectOwnership', () => ({ projectInTenantCached: mocks.owned }));
vi.mock('../../application/llm/projectFactsStore', () => ({
  hostDirectoryHashReader: () => async () => null,
  parseFactFileAnchors: (value: unknown) => (Array.isArray(value) ? value : undefined),
}));
vi.mock('../../application/llm/projectFactsRecall', () => ({ recallProjectFacts: vi.fn() }));
vi.mock('../../application/knowledge/knowledgeWritePorts', () => ({ knowledgeWritePortsFor: () => ({ store: {}, extracted: {} }) }));
vi.mock('../../application/knowledge/writeKnowledge', () => ({ writeKnowledge: mocks.write }));
vi.mock('../../application/knowledge/deleteKnowledgeFact', () => ({ deleteKnowledgeFact: vi.fn() }));
vi.mock('../../application/llm/projectMemory', () => ({ cacheProjectAnswer: vi.fn(), resolveMemoryAnswer: vi.fn() }));
vi.mock('../../application/llm/memoryAnswerChat', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/llm/memoryAnswerChat')>()),
  resolveAnswerChat: vi.fn(),
  chatAnswerOrigin: vi.fn(async () => null),
}));
vi.mock('../../application/llm/memoryAnswerSavings', () => ({ recordMemoryAnswerSavings: vi.fn(async () => {}) }));
vi.mock('../../application/llm/savingsLedger', () => ({ normalizeUsageSurface: () => 'web' }));
vi.mock('../../application/llm/evermindRuntime', () => ({}));
// The platform idempotency store, swapped for an in-memory one (the policy module stays real).
vi.mock('../../application/shared/idempotentReplay', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/shared/idempotentReplay')>()),
  createCacheIdempotencyStore: (): IdempotencyStore => ({
    get: async (t, k) => (mocks.rows.get(`${t}:${k}`) as StoredIdempotentResponse | undefined) ?? null,
    put: async (t, k, r) => { mocks.rows.set(`${t}:${k}`, r); },
  }),
}));

import { createProjectFactsRoutes } from './projectFactsRoutes';

const db = {} as never;
let version = 0;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows.clear();
  version = 0;
  mocks.owned.mockResolvedValue(true);
  // Each executed write bumps the project's facts version once, as upsertProjectFacts does.
  mocks.write.mockImplementation(async () => { version += 1; return { factsWritten: 1 }; });
});

const post = (body: unknown, key?: string) => createProjectFactsRoutes(db).request('/42/facts', {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
  body: JSON.stringify(body),
}, {});

describe('regression: project fact writes honour Idempotency-Key (MEM-G124)', () => {
  it('answers a duplicate key with the first result and writes (bumps the version) once', async () => {
    const body = { key: 'build', content: 'The build uses a signed artifact.', source: 'vscode' };
    const first = await post(body, 'project-fact:42:c1:abc');
    const retry = await post(body, 'project-fact:42:c1:abc');
    expect(first.status).toBe(200);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual(await first.json());
    expect(retry.headers.get('x-builderforce-idempotent-replay')).toBe('true');
    expect(mocks.write).toHaveBeenCalledTimes(1);
    expect(version).toBe(1);
  });

  it('executes a different key (a new write) again', async () => {
    await post({ key: 'build', content: 'one' }, 'project-fact:42:c1:aaa');
    await post({ key: 'build', content: 'two' }, 'project-fact:42:c2:bbb');
    expect(mocks.write).toHaveBeenCalledTimes(2);
    expect(version).toBe(2);
  });

  it('refuses one key reused for a different body (422) instead of writing it', async () => {
    await post({ key: 'build', content: 'one' }, 'project-fact:42:c1:aaa');
    const reused = await post({ key: 'build', content: 'two' }, 'project-fact:42:c1:aaa');
    expect(reused.status).toBe(422);
    expect(mocks.write).toHaveBeenCalledTimes(1);
  });

  it('writes every request that carries no key, as before', async () => {
    await post({ key: 'build', content: 'one' });
    await post({ key: 'build', content: 'one' });
    expect(mocks.write).toHaveBeenCalledTimes(2);
  });
});
