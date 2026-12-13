import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

import { catalogPageMetadata, pageMetadata } from './seo';

describe('catalogPageMetadata', () => {
  it('regression: builds the same metadata as pageMetadata from the namespace title and description', async () => {
    expect(await catalogPageMetadata('demo.seo', '/demo')).toEqual(
      pageMetadata({ title: 'demo.seo.title', description: 'demo.seo.description', path: '/demo' }),
    );
  });

  it('regression: reads the named keys and the social title only when an ogTitle key is given', async () => {
    const meta = await catalogPageMetadata('agents.skills', '/agents/skills', { title: 'metaTitle', description: 'metaDescription', ogTitle: 'ogTitle' });
    expect(meta).toEqual(
      pageMetadata({ title: 'agents.skills.metaTitle', description: 'agents.skills.metaDescription', path: '/agents/skills', ogTitle: 'agents.skills.ogTitle' }),
    );
    expect(meta.openGraph?.title).toBe('agents.skills.ogTitle');
  });
});
