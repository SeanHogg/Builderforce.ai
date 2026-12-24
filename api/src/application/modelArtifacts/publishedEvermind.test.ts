/** resolvePublishedEvermind — the ONE `:slug` resolution of the Studio models surface, over its two ports. */
import { describe, expect, it } from 'vitest';
import { EVERMIND_VENDOR_PREFIX } from '@builderforce/model-artifact';
import { resolvePublishedEvermind, type PublishedEvermindDeps } from './publishedEvermind';

function deps(baseModel: string | null | undefined, owned = true): PublishedEvermindDeps {
  return {
    resolve: async () => (baseModel === undefined ? null : ({ id: 'm', slug: 's', name: 'S', baseModel }) as never),
    scope: { owns: async () => owned },
  };
}

describe('resolvePublishedEvermind', () => {
  it('resolves an owned Evermind model to its immutable ref', async () => {
    await expect(resolvePublishedEvermind(deps(`${EVERMIND_VENDOR_PREFIX}models/7/abc`), 's')).resolves.toMatchObject({ ref: 'models/7/abc', tm: { slug: 's' } });
  });

  it('is null for no model, or a model that is not Evermind', async () => {
    await expect(resolvePublishedEvermind(deps(undefined), 's')).resolves.toBeNull();
    await expect(resolvePublishedEvermind(deps('gpt-4o'), 's')).resolves.toBeNull();
    await expect(resolvePublishedEvermind(deps(null), 's')).resolves.toBeNull();
  });

  it('is null when the weights are not the tenant\'s own', async () => {
    await expect(resolvePublishedEvermind(deps(`${EVERMIND_VENDOR_PREFIX}models/8/theirs`, false), 's')).resolves.toBeNull();
  });
});
