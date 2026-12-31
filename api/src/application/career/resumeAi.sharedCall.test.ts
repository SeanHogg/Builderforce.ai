import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ completeJson: vi.fn() }));
vi.mock('../llm/completeJson', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../llm/completeJson')>()),
  completeJson: mocks.completeJson,
}));

import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { MAX_DECLARED_ATTEMPT_TIMEOUT_MS } from '../llm/vendors/attemptTimeout';
import { ResumeAiService } from './resumeAi';

/** Let work that is not on a faked timer (the key's digest) run. */
async function settle() {
  for (let i = 0; i < 20; i++) await new Promise<void>((resolve) => { setImmediate(resolve); });
}

describe('ResumeAiService · concurrent identical questions', () => {
  beforeEach(() => {
    __clearL1CacheForTests();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });
  afterEach(() => { vi.useRealTimers(); });

  it('regression: a model call at its longest allowed attempt is not paid for twice', async () => {
    mocks.completeJson.mockImplementation(() => new Promise((resolve) => {
      setTimeout(() => resolve({ ok: true, value: {}, model: 'm' }), MAX_DECLARED_ATTEMPT_TIMEOUT_MS);
    }));
    const service = new ResumeAiService({} as never);
    const grades = Promise.all([1, 2, 3].map(() => service.gradeResume(7, 'Jane Doe\n- Led the payments team')));
    await settle();
    expect(mocks.completeJson).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(MAX_DECLARED_ATTEMPT_TIMEOUT_MS);
    await settle();
    expect((await grades).map((grade) => grade.model)).toEqual(['m', 'm', 'm']);
    expect(mocks.completeJson).toHaveBeenCalledTimes(1);
  });
});
