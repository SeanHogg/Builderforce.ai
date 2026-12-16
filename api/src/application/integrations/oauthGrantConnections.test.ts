import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { driveConnections, mailboxConnections } from '../../infrastructure/database/schema';

vi.mock('./oauthTokenVault', () => ({ sealOAuthTokens: vi.fn() }));

import { sealOAuthTokens } from './oauthTokenVault';
import { markOAuthGrantRevoked, saveOAuthGrantConnection } from './oauthGrantConnections';

const COLUMNS = { id: mailboxConnections.id } as const;
const grant = {
  tenantId: 7,
  userId: 'u1',
  provider: 'google',
  accountEmail: 'Me@X.com',
  displayName: 'Me',
  accessToken: 'tok',
  refreshToken: 'ref',
  expiresInSeconds: 60,
  scope: 'mail',
};

beforeEach(() => {
  vi.mocked(sealOAuthTokens).mockReset().mockResolvedValue({ enc: 'E', iv: 'I' });
});

describe('saveOAuthGrantConnection', () => {
  it('seals the grant and upserts it connected, lowercasing the account, with the table extras on insert only', async () => {
    const db = fakeDb([[{ id: 5 }]]);
    const view = await saveOAuthGrantConnection(
      db as unknown as Db, {} as Env, mailboxConnections, COLUMNS, grant, (row: { id: number }) => ({ viewId: row.id }),
      { values: { allowSending: false } },
    );

    expect(view).toEqual({ viewId: 5 });
    expect(vi.mocked(sealOAuthTokens).mock.calls[0]![1]).toBe(7);
    expect(vi.mocked(sealOAuthTokens).mock.calls[0]![2]).toMatchObject({ accessToken: 'tok', refreshToken: 'ref', scope: 'mail' });

    const call = db.calls[0]!;
    expect(call.kind).toBe('insert');
    expect(call.chain).toEqual(['values', 'onConflictDoUpdate', 'returning']);
    expect(call.payload).toMatchObject({
      tenantId: 7, userId: 'u1', provider: 'google', accountEmail: 'me@x.com', displayName: 'Me',
      tokenEnc: 'E', tokenIv: 'I', scope: 'mail', status: 'connected', lastError: null, allowSending: false,
    });
    expect((call.payload as { expiresAt: unknown }).expiresAt).toBeInstanceOf(Date);
  });

  it('a grant with no expiry stores none, and a missing scope/display name store empty strings', async () => {
    const db = fakeDb([[{ id: 1 }]]);
    await saveOAuthGrantConnection(
      db as unknown as Db, {} as Env, driveConnections, COLUMNS,
      { tenantId: 7, userId: 'u1', provider: 'google', accountEmail: 'a@x.com', accessToken: 't' }, (row: { id: number }) => row,
    );
    expect(db.calls[0]!.payload).toMatchObject({ expiresAt: null, scope: '', displayName: '' });
  });
});

describe('markOAuthGrantRevoked', () => {
  it('writes status revoked with the error capped at 1000 chars, tenant-scoped', async () => {
    const db = fakeDb([[]]);
    await markOAuthGrantRevoked(db as unknown as Db, mailboxConnections, 7, 3, 'x'.repeat(1_500));

    const call = db.calls[0]!;
    expect(call.kind).toBe('update');
    expect(call.chain).toEqual(['set', 'where']);
    expect(call.payload).toMatchObject({ status: 'revoked', lastError: 'x'.repeat(1_000) });
    expect(call.where).toBeDefined();
  });
});
