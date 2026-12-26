/** What a stored OpenRouter connection looks like to everyone who may not see its key. */
import { expect, it } from 'vitest';
import { toConnection } from './openRouterConnectionStore';

const row = { id: 3, label: 'Team', models: ['a/one'], priority: 2, keyEnc: 'ciphertext' };

it('says whether there is a key, never the key', () => {
  expect(toConnection(row)).toEqual({ id: 3, label: 'Team', models: ['a/one'], priority: 2, hasKey: true });
  expect(toConnection({ ...row, keyEnc: null, priority: null })).toEqual({ id: 3, label: 'Team', models: ['a/one'], priority: null, hasKey: false });
});

it('regression: a column added to the row does not come out by itself', () => {
  const wider = { ...row, createdByUserId: 'u1', tenantId: 7 };
  expect(Object.keys(toConnection(wider)).sort()).toEqual(['hasKey', 'id', 'label', 'models', 'priority']);
});
