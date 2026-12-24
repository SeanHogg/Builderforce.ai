import { describe, expect, it } from 'vitest';
import { assertOwnedModelRefs, evermindRefOf, OwnModelNotOwnedError } from './ownedEvermindRef';
import { ownModelRefScope } from './ownModelRefScope';

const scopeOf = (tenantId: number) => ownModelRefScope({ tenantId });

describe('evermindRefOf', () => {
  it('is the ref after evermind/, trimmed, and null for anything else', () => {
    expect(evermindRefOf(' evermind/models/7/a ')).toBe('models/7/a');
    expect(evermindRefOf('gpt-4o')).toBeNull();
    expect(evermindRefOf(null)).toBeNull();
    expect(evermindRefOf('')).toBeNull();
  });
});

describe('assertOwnedModelRefs', () => {
  it('passes a non-Evermind base and the tenant\'s own refs', async () => {
    await expect(assertOwnedModelRefs(scopeOf(7), { baseModel: 'gpt-4o' })).resolves.toBeUndefined();
    await expect(assertOwnedModelRefs(scopeOf(7), { baseModel: 'evermind/models/7/a', trainedModelRef: 'evermind-models/7/u' })).resolves.toBeUndefined();
    await expect(assertOwnedModelRefs(scopeOf(7), {})).resolves.toBeUndefined();
  });

  it('regression: tenant A pointing baseModel at tenant B\'s prefix is refused, typed 403 model_not_owned', async () => {
    const err = await assertOwnedModelRefs(scopeOf(7), { baseModel: 'evermind/models/8/b' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OwnModelNotOwnedError);
    expect((err as OwnModelNotOwnedError).status).toBe(403);
    expect((err as OwnModelNotOwnedError).fields).toMatchObject({ code: 'model_not_owned' });
  });

  it('regression: a trainedModelRef naming another tenant (or walking out of its own folder) is refused', async () => {
    await expect(assertOwnedModelRefs(scopeOf(7), { trainedModelRef: 'evermind-models/8/u' })).rejects.toBeInstanceOf(OwnModelNotOwnedError);
    await expect(assertOwnedModelRefs(scopeOf(7), { trainedModelRef: 'models/7/../8/x' })).rejects.toBeInstanceOf(OwnModelNotOwnedError);
  });
});
