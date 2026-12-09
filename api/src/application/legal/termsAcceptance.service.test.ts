/**
 * AUTH-G025 — the terms gate exempts platform service accounts (the QA agent): nobody can
 * click "accept" for a machine, so it must never be answered with a 428.
 */
import { describe, expect, it } from 'vitest';
import { checkTermsAcceptance } from './termsAcceptance';

/** select().from().where()[.orderBy()].limit() answers from a queue: active terms, accepted version, user row. */
function queueDb(answers: unknown[][]) {
  const queue = [...answers];
  const chain: Record<string, unknown> = {};
  chain.from = () => chain;
  chain.where = () => chain;
  chain.orderBy = () => chain;
  chain.limit = () => Promise.resolve(queue.shift() ?? []);
  return { db: { select: () => chain } as never, remaining: () => queue.length };
}

describe('regression: checkTermsAcceptance and service accounts', () => {
  it('a QA agent that never accepted the active terms does not need to', async () => {
    const { db } = queueDb([[{ version: '2.0.0' }], [], [{ accountType: 'qa_agent' }]]);
    expect(await checkTermsAcceptance(db, 'u-qa')).toEqual({ requiredVersion: '2.0.0', acceptedVersion: null, needsAcceptance: false });
  });

  it('a person who has not accepted still must (the exemption is by account type only)', async () => {
    const { db } = queueDb([[{ version: '2.0.0' }], [], [{ accountType: 'standard' }]]);
    expect((await checkTermsAcceptance(db, 'u1')).needsAcceptance).toBe(true);
  });

  it('a person who accepted pays no extra read', async () => {
    const { db, remaining } = queueDb([[{ version: '2.0.0' }], [{ version: '2.0.0' }], [{ accountType: 'standard' }]]);
    expect((await checkTermsAcceptance(db, 'u1')).needsAcceptance).toBe(false);
    expect(remaining()).toBe(1);
  });
});
