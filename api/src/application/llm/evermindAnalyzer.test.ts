import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { Env } from '../../env';

/**
 * The analyzer's contract has three halves worth pinning:
 *   1. the LOCAL coherence screen condemns garbage for free (no frontier call), so an
 *      audit is useful with no teacher, no budget and no network;
 *   2. the frontier review is parsed defensively — a model that returns prose, fenced
 *      JSON or nonsense must degrade to "local findings + a warning", never throw;
 *   3. REPAIR is write-through: a bad memory is FORGOTTEN and its correction RE-TAUGHT
 *      under the same prompt, then merged. Forgetting without re-teaching (or the
 *      reverse) would leave the model in a worse state than before.
 */

const mocks = vi.hoisted(() => ({
  contributions: vi.fn(),
  listMemories: vi.fn(),
  head: vi.fn(),
  learnText: vi.fn(),
  forget: vi.fn(),
  flush: vi.fn(),
  complete: vi.fn(),
  readProxyChoice: vi.fn(),
  teacher: vi.fn(),
}));

vi.mock('./projectEvermind', () => ({
  getProjectEvermindContributions: mocks.contributions,
  listProjectEvermindMemories: mocks.listMemories,
  getProjectEvermindHead: mocks.head,
  dispatchProjectEvermindLearnText: mocks.learnText,
  forgetProjectEvermindMemories: mocks.forget,
  flushProjectEvermind: mocks.flush,
}));
vi.mock('./LlmProxyService', () => ({
  llmProxyForPlan: () => ({ complete: mocks.complete }),
  readProxyChoice: mocks.readProxyChoice,
}));
vi.mock('./tenantProviderKeyService', () => ({
  resolveTenantLlmCredentials: async () => ({ anthropicOAuthToken: null, vendorKeys: {} }),
}));
vi.mock('./evermindTeacher', () => ({ resolveEvermindTeacherModel: mocks.teacher }));

const { analyzeProjectEvermindKnowledge, applyKnowledgeRepairs } = await import('./evermindAnalyzer');

const env = {} as Env;
const db = {} as never;

/** A learned memory as the inspection ring records it. */
const memory = (id: number, over: Record<string, unknown> = {}) => ({
  id, kind: 'text' as const, version: 3, at: 1, weight: 1,
  prompt: `task ${id}`,
  text: `A perfectly ordinary learned answer number ${id} about how the deployment pipeline works.`,
  ...over,
});

function contributions(recent: Array<Record<string, unknown>>, over: Record<string, unknown> = {}) {
  return { version: 3, seeded: true, mode: 'connected', teacherModel: 'claude-opus-5', recent, ...over };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.teacher.mockResolvedValue({ model: 'claude-opus-5' });
  mocks.head.mockResolvedValue({ version: 3, mode: 'connected' });
  mocks.learnText.mockResolvedValue({ ok: true, status: 200, body: {} });
  mocks.forget.mockResolvedValue({ ok: true, status: 200, body: { forgotten: 1 } });
  mocks.flush.mockResolvedValue({ ok: true, status: 200, body: { merged: 1, version: 4 } });
  mocks.complete.mockResolvedValue({ response: { status: 200 }, resolvedModel: 'claude-opus-5' });
  mocks.readProxyChoice.mockResolvedValue({ content: '{"findings":[]}' });
  // The analyzer walks the DURABLE memory history, not the console's first page.
  // Default it to whatever the test set as `recent`, so every existing case keeps
  // expressing its fixture the same way; the paging cases override this directly.
  mocks.listMemories.mockImplementation(async () => {
    const snapshot = (await mocks.contributions()) as { recent?: unknown } | undefined;
    const memories = Array.isArray(snapshot?.recent) ? snapshot.recent : [];
    return { memories, total: memories.length, truncated: false };
  });
});

describe('analyzeProjectEvermindKnowledge — local coherence screen', () => {
  it('condemns gibberish WITHOUT spending a frontier call on it', async () => {
    mocks.contributions.mockResolvedValue(contributions([
      memory(1, {
        text: 'Oredionisiing chats code related tot, bound reposea this inatic exie. A cainstiel was ore, '
          + 'thereb ancerin our propsal fromt bunted resole. Ther inatel sonce wortent flimber, and one '
          + 'grantile morest bindow will hance that trumal serite.',
      }),
    ]));
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]?.verdict).toBe('incoherent');
    expect(out.findings[0]?.source).toBe('coherence-gate');
    // Nothing survived the screen, so there was nothing left to review.
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('skips weight deltas — a diff carries no text to audit', async () => {
    mocks.contributions.mockResolvedValue(contributions([{ id: 9, kind: 'delta', version: 3, at: 1, weight: 1 }]));
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    expect(out.analyzed).toBe(0);
    expect(out.findings).toHaveLength(0);
    expect(mocks.complete).not.toHaveBeenCalled();
  });
});

describe('analyzeProjectEvermindKnowledge — audits the whole history, not one page', () => {
  it('reviews memories far beyond the console page, and batches the frontier calls', async () => {
    // 60 memories: three REVIEW_BATCH_SIZE(24) batches. Before the durable per-memory
    // store the audit could only ever see 24 — everything older was in the weights,
    // recallable, and invisible to review.
    const many = Array.from({ length: 60 }, (_, i) => memory(i + 1));
    mocks.contributions.mockResolvedValue(contributions([]));
    mocks.listMemories.mockResolvedValue({ memories: many, total: 60, truncated: false });

    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);

    expect(out.analyzed).toBe(60);
    expect(out.total).toBe(60);
    expect(out.truncated).toBe(false);
    // Three batches, not one oversized prompt that the vendor would truncate — a
    // truncated prompt drops memories from the audit silently, which is the exact
    // failure mode this whole change exists to remove.
    expect(mocks.complete).toHaveBeenCalledTimes(3);
  });

  it('says so when it reviewed only part of the history', async () => {
    const page = Array.from({ length: 24 }, (_, i) => memory(i + 1));
    mocks.contributions.mockResolvedValue(contributions([]));
    mocks.listMemories.mockResolvedValue({ memories: page, total: 812, truncated: true });

    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);

    // "nothing looks wrong" about 24 of 812 memories is not a clean model, and the
    // caller has to be able to tell the difference.
    expect(out.analyzed).toBe(24);
    expect(out.total).toBe(812);
    expect(out.truncated).toBe(true);
  });

  it('reports partial grading when a review batch fails, instead of reading as clean', async () => {
    const many = Array.from({ length: 48 }, (_, i) => memory(i + 1));
    mocks.contributions.mockResolvedValue(contributions([]));
    mocks.listMemories.mockResolvedValue({ memories: many, total: 48, truncated: false });
    // First batch errors, second succeeds.
    mocks.complete
      .mockRejectedValueOnce(new Error('upstream 529'))
      .mockResolvedValue({ response: { status: 200 }, resolvedModel: 'claude-opus-5' });

    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);

    expect(out.warning).toBeDefined();
    expect(out.warning).toContain('1 of 2');
    expect(out.warning).toContain('upstream 529');
  });
});

describe('analyzeProjectEvermindKnowledge — frontier review', () => {
  it('returns per-memory verdicts and corrections', async () => {
    mocks.contributions.mockResolvedValue(contributions([memory(1), memory(2)]));
    mocks.readProxyChoice.mockResolvedValue({
      content: JSON.stringify({
        findings: [
          { id: 1, verdict: 'incorrect', issue: 'The retry limit is 3, not 30.', correction: 'The deployment pipeline retries a failed step three times before giving up.' },
          { id: 2, verdict: 'ok' },
        ],
      }),
    });
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    expect(out.model).toBe('claude-opus-5');
    expect(out.analyzed).toBe(2);
    // `ok` rows are not findings — only what needs attention is reported.
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]).toMatchObject({ id: 1, verdict: 'incorrect', source: 'frontier' });
    expect(out.findings[0]?.correction).toMatch(/three times/);
  });

  it('parses fenced JSON with a preamble', async () => {
    mocks.contributions.mockResolvedValue(contributions([memory(1)]));
    mocks.readProxyChoice.mockResolvedValue({
      content: 'Here is my audit:\n```json\n{"findings":[{"id":1,"verdict":"outdated","issue":"Superseded."}]}\n```',
    });
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    expect(out.findings[0]?.verdict).toBe('outdated');
  });

  it('never attaches a correction to an unrepairable verdict', async () => {
    mocks.contributions.mockResolvedValue(contributions([memory(1)]));
    mocks.readProxyChoice.mockResolvedValue({
      content: JSON.stringify({ findings: [{ id: 1, verdict: 'unusable', issue: 'It is a stack trace.', correction: 'invented replacement' }] }),
    });
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    // `unusable`/`redundant` are dropped, never rewritten — a stray correction from the
    // reviewer must not become taught knowledge.
    expect(out.findings[0]?.correction).toBeUndefined();
  });

  it('degrades to local findings + a warning when the review model errors', async () => {
    mocks.contributions.mockResolvedValue(contributions([memory(1)]));
    mocks.complete.mockResolvedValue({ response: { status: 503 }, resolvedModel: '' });
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    expect(out.warning).toMatch(/503/);
    expect(out.findings).toHaveLength(0); // the memory was fine locally
  });

  it('degrades when the review model returns unusable output', async () => {
    mocks.contributions.mockResolvedValue(contributions([memory(1)]));
    mocks.readProxyChoice.mockResolvedValue({ content: 'I had a look and it seems mostly fine to me!' });
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    expect(out.warning).toMatch(/JSON/i);
  });

  it('never throws when the gateway call itself rejects', async () => {
    mocks.contributions.mockResolvedValue(contributions([memory(1)]));
    mocks.complete.mockRejectedValue(new Error('socket hang up'));
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    expect(out.warning).toMatch(/socket hang up/);
  });
});

describe('applyKnowledgeRepairs — write-through repair', () => {
  const finding = {
    id: 1, verdict: 'incorrect' as const, issue: 'wrong', prompt: 'How many retries?',
    excerpt: 'thirty retries', correction: 'The pipeline retries three times.', source: 'frontier' as const,
  };

  it('re-teaches the correction under the SAME prompt, forgets the old memory, and merges', async () => {
    const out = await applyKnowledgeRepairs(env, db, 7, 42, [finding]);
    expect(mocks.learnText).toHaveBeenCalledWith(env, 7, 42, finding.correction, undefined, finding.prompt);
    expect(mocks.forget).toHaveBeenCalledWith(env, 7, 42, [1]);
    expect(mocks.flush).toHaveBeenCalled();
    expect(out).toMatchObject({ corrected: 1, forgotten: 1, merged: 1, version: 4 });
  });

  it('forgets an unrepairable memory WITHOUT teaching anything', async () => {
    const out = await applyKnowledgeRepairs(env, db, 7, 42, [
      { id: 5, verdict: 'unusable', issue: 'stack trace', excerpt: '…', source: 'frontier' },
    ]);
    expect(mocks.learnText).not.toHaveBeenCalled();
    expect(mocks.forget).toHaveBeenCalledWith(env, 7, 42, [5]);
    // Nothing was taught, so there is nothing to merge.
    expect(mocks.flush).not.toHaveBeenCalled();
    expect(out.corrected).toBe(0);
  });

  it('leaves `ok` findings entirely alone', async () => {
    const out = await applyKnowledgeRepairs(env, db, 7, 42, [
      { id: 2, verdict: 'ok', issue: '', excerpt: '…', source: 'frontier' },
    ]);
    expect(mocks.learnText).not.toHaveBeenCalled();
    expect(mocks.forget).not.toHaveBeenCalled();
    expect(out).toMatchObject({ corrected: 0, forgotten: 0 });
  });

  it('cannot re-teach a correction into a FROZEN model, and says which one and why', async () => {
    mocks.head.mockResolvedValue({ version: 3, mode: 'offline-frozen' });
    const out = await applyKnowledgeRepairs(env, db, 7, 42, [finding]);
    expect(mocks.learnText).not.toHaveBeenCalled();
    // The memory keeps its (wrong) knowledge: forgetting it with no correction taught
    // would leave a hole rather than a fix.
    expect(mocks.forget).not.toHaveBeenCalled();
    expect(out.skipped[0]).toMatchObject({ id: 1 });
    expect(out.skipped[0]?.reason).toMatch(/frozen/i);
  });

  it('still purges junk from a FROZEN model — forgetting is not a weight update', async () => {
    // The case an operator actually hits: the model was quarantined FOR emitting junk,
    // so learning is frozen, and the audit is mostly `unusable` rows with no correction
    // to teach. Those need no learning to remove, and refusing them left the operator
    // unable to clear the very noise that broke the model.
    mocks.head.mockResolvedValue({ version: 3, mode: 'offline-frozen' });
    const out = await applyKnowledgeRepairs(env, db, 7, 42, [
      { id: 5, verdict: 'unusable', issue: 'a stack trace, not knowledge', excerpt: '…', source: 'frontier' },
      { id: 6, verdict: 'redundant', issue: 'duplicate of 5', excerpt: '…', source: 'coherence-gate' },
    ]);
    expect(mocks.learnText).not.toHaveBeenCalled();
    expect(mocks.forget).toHaveBeenCalledWith(env, 7, 42, [5, 6]);
    expect(out.skipped).toEqual([]);
  });

  it('does NOT forget a memory whose correction failed to re-teach', async () => {
    // Forgetting here would destroy the old knowledge and put nothing in its place.
    mocks.learnText.mockResolvedValue({ ok: false, status: 503, body: { error: 'coordinator unavailable' } });
    const out = await applyKnowledgeRepairs(env, db, 7, 42, [finding]);
    expect(mocks.forget).not.toHaveBeenCalled();
    expect(out.skipped[0]).toMatchObject({ id: 1, reason: 'coordinator unavailable' });
  });
});

describe('analyzeProjectEvermindKnowledge — finding excerpts', () => {
  const GIBBERISH = 'Oredionisiing chats code related tot, bound reposea this inatic exie. A cainstiel was ore, '
    + 'thereb ancerin our propsal fromt bunted resole. Ther inatel sonce wortent flimber, and one '
    + 'grantile morest bindow will hance that trumal serite.';
  const MORE = ' Flombert quazzle trinot bexwar plindo, sammerath vuxi grontel weppa dorinth kalvexo. '
    + 'Brindle smorvat quenty plasko driveneth wulpo tarngel.';

  it('regression: a text one character past the display budget is shown whole, not clipped', async () => {
    const fits = (GIBBERISH + MORE + MORE).slice(0, 401);
    mocks.contributions.mockResolvedValue(contributions([memory(1, { text: fits })]));
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    expect(out.findings[0]?.excerpt).toBe(fits);
  });

  it('clips a longer text to the display budget, then an ellipsis', async () => {
    mocks.contributions.mockResolvedValue(contributions([memory(1, { text: `${GIBBERISH} `.repeat(3) })]));
    const out = await analyzeProjectEvermindKnowledge(env, db, 7, 42);
    const excerpt = out.findings[0]?.excerpt ?? '';
    expect(excerpt).toHaveLength(401);
    expect(excerpt.endsWith('…')).toBe(true);
  });
});
