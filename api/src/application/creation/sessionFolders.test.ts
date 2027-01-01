import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { cleanFolderName, ensureCreationSessionFolder } from './sessionFolders';

const dbWith = (rows: unknown[]) => {
  const insert = vi.fn(() => ({ values: () => ({ returning: async () => [{ id: 'new' }] }) }));
  const db = { select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }), insert } as unknown as Db;
  return { db, insert };
};
const input = { tenantId: 7, segmentId: 'seg', userId: 'u', name: 'Plans' };

describe('session folders', () => {
  it('trims a name, and refuses an empty one', () => {
    expect(cleanFolderName('  Plans  ')).toBe('Plans');
    expect(cleanFolderName('   ')).toBeNull();
    expect(cleanFolderName(3)).toBeNull();
  });

  it('answers the folder of that name, and creates one only when there is none', async () => {
    const held = dbWith([{ id: 'held' }]);
    expect(await ensureCreationSessionFolder(held.db, input)).toEqual({ folder: { id: 'held' }, created: false });
    expect(held.insert).not.toHaveBeenCalled();
    expect(await ensureCreationSessionFolder(dbWith([]).db, input)).toEqual({ folder: { id: 'new' }, created: true });
  });
});
