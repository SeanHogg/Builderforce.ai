import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';

const signEmulationJwt = vi.fn(async (..._a: unknown[]) => 'new-token');
vi.mock('../../infrastructure/auth/JwtService', () => ({
  signEmulationJwt: (...a: unknown[]) => signEmulationJwt(...a),
  decodeJwtPayload: () => ({ jti: 'jti-new' }),
}));
const writeAdminAudit = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('../../infrastructure/audit/adminAudit', () => ({ writeAdminAudit: (...a: unknown[]) => writeAdminAudit(...a) }));
const revokeSessionTokens = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('../auth/sessionRevocation', () => ({ revokeSessionTokens: (...a: unknown[]) => revokeSessionTokens(...a) }));
const invalidateEmulationSession = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('./emulationSessions', () => ({ invalidateEmulationSession: (...a: unknown[]) => invalidateEmulationSession(...a) }));
const resolveImpersonationRole = vi.fn();
vi.mock('./impersonationRole', () => ({ resolveImpersonationRole: (...a: unknown[]) => resolveImpersonationRole(...a) }));

const {
  endImpersonationSession, switchImpersonationRole, getActiveImpersonation,
  listImpersonationSessions, getImpersonationSession, sessionDatesIso, retireSessionToken,
} = await import('./adminImpersonationSessions');

const env = { JWT_SECRET: 's' } as never;
const started = new Date(Date.now() - 5 * 60_000);
const session = {
  id: 'sess-1', targetUserId: 'u-1', tenantId: 7, roleOverride: 'viewer', tokenJti: 'jti-old',
  startedAt: started, endedAt: null, expiresAt: new Date(Date.now() + 1000), writeBlockCount: 2, debuggerEnabled: false,
};

describe('sessionDatesIso / retireSessionToken', () => {
  it('serialises set dates and nulls unset ones', () => {
    expect(sessionDatesIso({ startedAt: started, endedAt: null, expiresAt: null }))
      .toEqual({ startedAt: started.toISOString(), endedAt: null, expiresAt: null });
  });
  it('drops the cached verdict and revokes the JTI only when there is one', async () => {
    const db = fakeDb();
    await retireSessionToken(env, db as unknown as Db, 's1', 'j1');
    await retireSessionToken(env, db as unknown as Db, 's2', null);
    expect(invalidateEmulationSession).toHaveBeenCalledTimes(2);
    expect(revokeSessionTokens).toHaveBeenCalledTimes(1);
  });
});

describe('endImpersonationSession', () => {
  it('404s an unknown session and 409s an ended one without writing', async () => {
    const none = fakeDb([[]]);
    expect(await endImpersonationSession(env, none as unknown as Db, 'a', 's')).toEqual({ ok: false, status: 404, error: 'Session not found' });
    const ended = fakeDb([[{ ...session, endedAt: new Date() }]]);
    expect(await endImpersonationSession(env, ended as unknown as Db, 'a', 's')).toMatchObject({ ok: false, status: 409 });
    expect(ended.calls.some((c) => c.kind === 'update')).toBe(false);
  });
  it('marks MANUAL end, retires the token, audits and reports minutes', async () => {
    const db = fakeDb([[session], []]);
    const res = await endImpersonationSession(env, db as unknown as Db, 'admin-1', 'sess-1');
    expect(res).toMatchObject({ ok: true, sessionId: 'sess-1', durationMinutes: 5 });
    expect(db.calls[1]!.payload).toMatchObject({ endReason: 'MANUAL' });
    expect(revokeSessionTokens).toHaveBeenCalledWith(db, env, { jti: 'jti-old' });
    expect(writeAdminAudit).toHaveBeenCalledWith(db, 'IMPERSONATION_ENDED', 'admin-1', expect.objectContaining({ tenantId: 7 }));
  });
});

describe('switchImpersonationRole', () => {
  it('404s when there is no active session of the admin', async () => {
    const db = fakeDb([[]]);
    expect(await switchImpersonationRole(env, db as unknown as Db, 'a', 's', 'viewer')).toMatchObject({ ok: false, status: 404 });
  });
  it('relays a role refusal', async () => {
    resolveImpersonationRole.mockResolvedValueOnce({ ok: false, status: 403, error: 'too high' });
    const db = fakeDb([[session]]);
    expect(await switchImpersonationRole(env, db as unknown as Db, 'a', 's', 'owner')).toEqual({ ok: false, status: 403, error: 'too high' });
  });
  it('records the switch, stores the new JTI, retires the old token and audits', async () => {
    resolveImpersonationRole.mockResolvedValueOnce({ ok: true, role: 'developer' });
    const db = fakeDb([[session], [], []]);
    const res = await switchImpersonationRole(env, db as unknown as Db, 'admin-1', 'sess-1', 'developer');
    expect(res).toEqual({ ok: true, token: 'new-token', role: 'developer' });
    expect(db.calls[1]!.payload).toEqual({ sessionId: 'sess-1', fromRole: 'viewer', toRole: 'developer' });
    expect(db.calls[2]!.payload).toEqual({ roleOverride: 'developer', tokenJti: 'jti-new' });
    expect(revokeSessionTokens).toHaveBeenCalledWith(db, env, { jti: 'jti-old' });
    expect(writeAdminAudit).toHaveBeenCalledWith(db, 'IMPERSONATION_PERSONA_SWITCHED', 'admin-1', expect.anything());
  });
});

describe('impersonation reads', () => {
  it('active: null when none, else session with user and tenant', async () => {
    expect(await getActiveImpersonation(fakeDb([[]]) as unknown as Db, 'a')).toBeNull();
    const db = fakeDb([[session], [{ id: 'u-1' }], [{ id: 7 }]]);
    expect(await getActiveImpersonation(db as unknown as Db, 'a')).toMatchObject({
      id: 'sess-1', role: 'viewer', user: { id: 'u-1' }, tenant: { id: 7 },
    });
  });
  it('list: adds ISO dates to each row', async () => {
    const db = fakeDb([[{ ...session }]]);
    const rows = await listImpersonationSessions(db as unknown as Db, 50, 0);
    expect(rows[0]).toMatchObject({ startedAt: started.toISOString(), endedAt: null });
  });
  it('detail: null when absent, else session, target and switch history', async () => {
    expect(await getImpersonationSession(fakeDb([[]]) as unknown as Db, 'x')).toBeNull();
    const at = new Date();
    const db = fakeDb([[session], [{ id: 1, switchedAt: at }], [{ id: 'u-1' }]]);
    const detail = await getImpersonationSession(db as unknown as Db, 'sess-1');
    expect(detail!.session).toMatchObject({ targetUser: { id: 'u-1' } });
    expect(detail!.roleSwitches[0]!.switchedAt).toBe(at.toISOString());
  });
});
