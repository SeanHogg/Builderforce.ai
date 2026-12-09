/**
 * AUTH-G025 — the per-tenant QA agent identity and the self-test session built on it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tenantMembers, users } from '../../infrastructure/database/schema';

const calls = vi.hoisted(() => ({
  membershipChanged: [] as unknown[][],
  revoked: [] as unknown[],
  audits: [] as Array<{ event: string; opts: Record<string, unknown> }>,
  webMints: [] as Record<string, unknown>[],
  tenantMints: [] as Record<string, unknown>[],
}));

vi.mock('../tenant/membershipChanged', () => ({
  membershipChanged: async (...args: unknown[]) => { calls.membershipChanged.push(args); },
}));
vi.mock('../auth/sessionRevocation', () => ({
  revokeSessionTokens: async (_db: unknown, _env: unknown, selector: unknown) => { calls.revoked.push(selector); return { revokedJtis: [] }; },
}));
vi.mock('../../infrastructure/audit/adminAudit', () => ({
  writeAdminAudit: async (_db: unknown, event: string, _actor: unknown, opts: Record<string, unknown>) => { calls.audits.push({ event, opts }); },
}));
vi.mock('../../infrastructure/auth/webSessionToken', () => ({
  mintWebSessionToken: async (_db: unknown, _secret: string, opts: Record<string, unknown>) => {
    calls.webMints.push(opts);
    // a real-shaped JWT body carrying the session id
    const body = Buffer.from(JSON.stringify({ sid: 'sid-1', jti: 'j1', exp: 9_999_999_999 })).toString('base64url');
    return { token: `h.${body}.s`, expiresIn: 900 };
  },
}));
vi.mock('../../infrastructure/auth/tenantSessionToken', () => ({
  mintTenantSessionToken: async (_db: unknown, _secret: string, opts: Record<string, unknown>) => {
    calls.tenantMints.push(opts);
    return { token: 'tenant-token', expiresIn: 5400 };
  },
}));

import { ensureQaAgentMember, qaAgentEmail, QaAgentIdentityConflictError } from './qaAgentIdentity';
import { isSelfTestExploration, issueQaSelfTestSession, revokeQaAgentSession } from './issueQaSelfTestSession';
import { QA_RUNNER_TOKEN_TTL_SECONDS } from './qaRunnerScope';
import { QA_AGENT_ACCOUNT_TYPE, isServiceAccount } from '../../domain/tenant/serviceAccount';
import { TenantRole } from '../../domain/shared/types';

/** A db whose selects answer from a queue, and which records inserts and updates by table. */
function queueDb(selects: unknown[][]) {
  const queue = [...selects];
  const inserts: Array<{ table: unknown; values: Record<string, unknown> }> = [];
  const updates: Array<{ table: unknown; set: Record<string, unknown> }> = [];
  const selectChain = () => {
    const chain: Record<string, unknown> = {};
    chain.from = () => chain;
    chain.where = () => chain;
    chain.limit = () => Promise.resolve(queue.shift() ?? []);
    return chain;
  };
  const db = {
    select: () => selectChain(),
    insert: (table: unknown) => ({
      values: (values: Record<string, unknown>) => {
        inserts.push({ table, values });
        return { onConflictDoNothing: () => Promise.resolve() };
      },
    }),
    update: (table: unknown) => ({
      set: (set: Record<string, unknown>) => {
        updates.push({ table, set });
        return { where: () => Promise.resolve() };
      },
    }),
  };
  return { db: db as never, inserts, updates };
}

const ENV = { JWT_SECRET: 'unit-secret', APP_URL: 'https://app.test/' } as never;
/** The row that rightfully owns the QA agent address: the passwordless `qa_agent` account. */
const QA_USER = { id: 'u-qa', accountType: QA_AGENT_ACCOUNT_TYPE, passwordHash: null };

beforeEach(() => {
  calls.membershipChanged = [];
  calls.revoked = [];
  calls.audits = [];
  calls.webMints = [];
  calls.tenantMints = [];
});

describe('ensureQaAgentMember', () => {
  it('creates the passwordless agent user and a VIEWER service membership on first use', async () => {
    const { db, inserts } = queueDb([[QA_USER], []]);
    const agent = await ensureQaAgentMember(db, ENV, 7);
    expect(agent).toEqual({ id: 'u-qa', email: 'qa-agent-t7@qa-agent.invalid' });
    const user = inserts.find((i) => i.table === users)!.values;
    expect(user).toMatchObject({ email: 'qa-agent-t7@qa-agent.invalid', accountType: QA_AGENT_ACCOUNT_TYPE });
    expect(user.accountTypeSelectedAt).toBeInstanceOf(Date);
    expect(user).not.toHaveProperty('passwordHash');
    expect(inserts.find((i) => i.table === tenantMembers)!.values).toMatchObject({
      tenantId: 7, userId: 'u-qa', role: TenantRole.VIEWER, seatKind: 'service', isActive: true,
    });
    expect(calls.membershipChanged).toEqual([[ENV, 7, ['u-qa'], 'grant']]);
  });

  it('is idempotent: a second call finds the same member and changes nothing', async () => {
    const { db, inserts, updates } = queueDb([[QA_USER], [{ id: 3, isActive: true, seatKind: 'service', role: TenantRole.VIEWER }]]);
    const agent = await ensureQaAgentMember(db, ENV, 7);
    expect(agent.id).toBe('u-qa');
    expect(inserts.filter((i) => i.table === tenantMembers)).toEqual([]);
    expect(updates).toEqual([]);
    expect(calls.membershipChanged).toEqual([]);
  });

  it('re-activates a deactivated agent membership as the service seat', async () => {
    const { db, updates } = queueDb([[QA_USER], [{ id: 3, isActive: false, seatKind: 'service', role: TenantRole.VIEWER }]]);
    await ensureQaAgentMember(db, ENV, 7);
    expect(updates.find((u) => u.table === tenantMembers)!.set).toMatchObject({ isActive: true, seatKind: 'service' });
    expect(calls.membershipChanged).toHaveLength(1);
  });

  it('regression: a reactivated membership is reset to VIEWER and the service seat, whatever it was widened to', async () => {
    const { db, updates } = queueDb([[QA_USER], [{ id: 3, isActive: false, seatKind: 'seat', role: TenantRole.OWNER }]]);
    await ensureQaAgentMember(db, ENV, 7);
    expect(updates.find((u) => u.table === tenantMembers)!.set).toEqual({ isActive: true, seatKind: 'service', role: TenantRole.VIEWER });
  });

  it('regression: refuses a row owning the address that is not the passwordless qa_agent account', async () => {
    for (const row of [
      { id: 'u-x', accountType: 'standard', passwordHash: null },
      { id: 'u-x', accountType: QA_AGENT_ACCOUNT_TYPE, passwordHash: 'hash' },
    ]) {
      const { db, inserts, updates } = queueDb([[row]]);
      await expect(ensureQaAgentMember(db, ENV, 7)).rejects.toBeInstanceOf(QaAgentIdentityConflictError);
      expect(inserts.filter((i) => i.table === tenantMembers)).toEqual([]);
      expect(updates).toEqual([]);
    }
  });

  it('is one agent per tenant, on a reserved .invalid address', () => {
    expect(qaAgentEmail(7)).not.toBe(qaAgentEmail(8));
    expect(qaAgentEmail(7).endsWith('.invalid')).toBe(true);
  });
});

describe('isServiceAccount', () => {
  it('is true for the QA agent account type or the service seat, false for people', () => {
    expect(isServiceAccount({ accountType: 'qa_agent' })).toBe(true);
    expect(isServiceAccount({ seatKind: 'service' })).toBe(true);
    for (const input of [{ accountType: 'standard' }, { accountType: 'guest' }, { seatKind: 'seat' }, { seatKind: 'collaborator' }, {}]) {
      expect(isServiceAccount(input)).toBe(false);
    }
  });
});

describe('regression: issueQaSelfTestSession (AUTH-G025)', () => {
  it('mints a web + tenant session (VIEWER) bound to one session id, stores it, audits it', async () => {
    const { db, updates } = queueDb([[QA_USER], [{ id: 3, isActive: true, seatKind: 'service', role: TenantRole.VIEWER }], [{ name: 'Acme' }]]);
    const session = await issueQaSelfTestSession(db, ENV, { tenantId: 7, exploration: { id: 'e1', credentialId: null, projectId: null } });
    expect(session).toEqual({
      webToken: expect.stringContaining('.'),
      tenantToken: 'tenant-token',
      user: { id: 'u-qa', email: 'qa-agent-t7@qa-agent.invalid' },
      tenant: { id: 7, name: 'Acme' },
      appBaseUrl: 'https://app.test',
      ttlSeconds: QA_RUNNER_TOKEN_TTL_SECONDS,
    });
    expect(calls.webMints[0]).toMatchObject({ userId: 'u-qa', sessionName: 'QA self-test e1', expiresIn: QA_RUNNER_TOKEN_TTL_SECONDS });
    expect(calls.tenantMints[0]).toMatchObject({ userId: 'u-qa', tenantId: 7, role: TenantRole.VIEWER, sessionId: 'sid-1', expiresIn: QA_RUNNER_TOKEN_TTL_SECONDS });
    expect(updates.some((u) => u.set.agentSessionId === 'sid-1')).toBe(true);
    expect(calls.audits).toEqual([{ event: 'QA_AGENT_SESSION_ISSUED', opts: { tenantId: 7, metadata: { explorationId: 'e1', sessionId: 'sid-1' } } }]);
  });

  it('a project target without a credential gets no session (and creates no agent)', async () => {
    const { db, inserts } = queueDb([]);
    expect(await issueQaSelfTestSession(db, ENV, { tenantId: 7, exploration: { id: 'e2', credentialId: null, projectId: 12 } })).toBeNull();
    expect(await issueQaSelfTestSession(db, ENV, { tenantId: 7, exploration: { id: 'e3', credentialId: 'c1', projectId: null } })).toBeNull();
    expect(inserts).toEqual([]);
    expect(calls.webMints).toEqual([]);
    expect(isSelfTestExploration({ credentialId: null, projectId: null })).toBe(true);
  });

  it('revokes exactly the stored session of the tenant\'s agent, and nothing when there is none', async () => {
    const { db } = queueDb([[{ id: 'u-qa' }]]);
    await revokeQaAgentSession(db, ENV, { tenantId: 7, agentSessionId: 'sid-1' });
    expect(calls.revoked).toEqual([{ userId: 'u-qa', sessionId: 'sid-1' }]);
    await revokeQaAgentSession(db, ENV, { tenantId: 7, agentSessionId: null });
    expect(calls.revoked).toHaveLength(1);
  });
});
