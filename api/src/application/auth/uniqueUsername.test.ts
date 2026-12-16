import { describe, expect, it } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { uniqueUsername } from './uniqueUsername';

/** A db whose `users.username` lookup answers "taken" for the first `takenCount` candidates, recording each candidate asked. */
function usernameDb(takenCount: number): { db: Db; asked: number } {
  const state = { asked: 0 };
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => {
      state.asked += 1;
      return state.asked <= takenCount ? [{ id: 'taken' }] : [];
    },
  };
  const db = { select: () => chain } as unknown as Db;
  return { db, get asked() { return state.asked; } };
}

describe('uniqueUsername (the one generator for OAuth, SSO and LTI account creation)', () => {
  it('uses the email local part, lowercased, with non-[a-z0-9_] replaced and cut to 20 chars', async () => {
    const { db } = usernameDb(0);
    expect(await uniqueUsername(db, 'Jane.Doe+tag@example.com')).toBe('jane_doe_tag');
    expect(await uniqueUsername(db, 'averyveryverylonglocalpart@example.com')).toBe('averyveryverylongloc');
  });

  it('dedupes a taken base as the base cut to 16 chars plus _<4 hex>', async () => {
    const fake = usernameDb(1);
    const name = await uniqueUsername(fake.db, 'averyveryverylonglocalpart@example.com');
    expect(name).toMatch(/^averyveryverylon_[0-9a-f]{4}$/);
    expect(fake.asked).toBe(2);
  });

  it('falls back to user_<8 hex> after five taken candidates', async () => {
    const fake = usernameDb(5);
    expect(await uniqueUsername(fake.db, 'jane@example.com')).toMatch(/^user_[0-9a-f]{8}$/);
    expect(fake.asked).toBe(5);
  });
});
