import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRODUCT_HOSTS, productHostOf, productHostRedirect } from './productHosts';

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');

describe('product hosts', () => {
  it('recognises each product subdomain and nothing that merely contains its name', () => {
    expect(productHostOf('studio.builderforce.ai')?.route).toBe('/create');
    expect(productHostOf('spawn.builderforce.ai')?.route).toBe('/spawn');
    expect(productHostOf('builderforce.ai')).toBeNull();
    expect(productHostOf('mystudio.builderforce.ai')).toBeNull();
    expect(productHostOf('respawn.builderforce.ai')).toBeNull();
  });

  it('sends a product host root to its route and leaves its own paths alone', () => {
    expect(productHostRedirect('spawn.builderforce.ai', '/')).toEqual({ pathname: '/spawn', hostname: null });
    expect(productHostRedirect('spawn.builderforce.ai', '/spawn/account')).toBeNull();
    expect(productHostRedirect('builderforce.ai', '/')).toBeNull();
  });

  it('regression: the retired Studio host sends everything to the canvas on the apex, permanently', () => {
    expect(productHostOf('studio.builderforce.ai')?.permanent).toBe(true);
    expect(productHostOf('spawn.builderforce.ai')?.permanent).toBe(false);
    expect(productHostRedirect('studio.builderforce.ai', '/')).toEqual({ pathname: '/create', hostname: 'builderforce.ai' });
    expect(productHostRedirect('studio.builderforce.ai', '/create/local-abc')).toEqual({ pathname: '/create/local-abc', hostname: 'builderforce.ai' });
    expect(productHostRedirect('studio.localhost', '/')).toEqual({ pathname: '/create', hostname: 'localhost' });
    // Every page, not a list of them: one nobody named still lands on the apex.
    expect(productHostRedirect('studio.builderforce.ai', '/login')).toEqual({ pathname: '/login', hostname: 'builderforce.ai' });
    expect(productHostRedirect('studio.builderforce.ai', '/dashboard/x')).toEqual({ pathname: '/dashboard/x', hostname: 'builderforce.ai' });
  });

  it('regression: the retired Studio host still serves its auth callbacks — a 301 would drop the host-scoped state cookie', () => {
    expect(productHostRedirect('studio.builderforce.ai', '/auth/callback')).toBeNull();
    expect(productHostRedirect('studio.builderforce.ai', '/auth/magic-link')).toBeNull();
    expect(productHostRedirect('studio.builderforce.ai', '/auth/popup-done')).toBeNull();
    // Whole segments only: `/authors` is not `/auth`.
    expect(productHostRedirect('studio.builderforce.ai', '/authors')).toEqual({ pathname: '/authors', hostname: 'builderforce.ai' });
  });
});

/**
 * `productHostRedirect(host, '/')` is only ever CALLED if facts outside this module
 * hold, and they were false in production on 2026-10-03 or would have been: the
 * middleware has to match `/`, the Worker has to be invoked for `/` at all (with the
 * assets binding, the prerendered `index.html` answers `/` and the Worker never
 * runs), and the host has to be routed to this Worker. The unit tests above passed
 * the whole time; the Studio host's root still served the marketing home page.
 */
describe('every product host redirect is reachable in production', () => {
  it('runs the Worker for the host root instead of serving the prerendered asset', () => {
    const wrangler = read('../../wrangler.toml');
    const rule = wrangler.match(/^run_worker_first[ \t]*=[ \t]*\[([^\]]*)\]/m)?.[1];
    expect(rule, 'frontend/wrangler.toml must declare assets.run_worker_first as an array').toBeDefined();
    expect(rule).toMatch(/(^|[["\s,])"\/"([\]\s,]|$)/);
  });

  it('matches the host root in the middleware matcher', () => {
    const matcher = read('../middleware.ts').match(/matcher:\s*\[([\s\S]*?)\]/)?.[1];
    expect(matcher, 'src/middleware.ts must export a config.matcher').toBeDefined();
    expect(matcher).toMatch(/(^|\s)'\/',/m);
  });

  it.each(PRODUCT_HOSTS.map((h) => [h.label]))('routes %s.builderforce.ai to this Worker and reserves it from user sites', (label) => {
    expect(read('../../wrangler.toml')).toContain(`pattern = "${label}.builderforce.ai/*"`);
    expect(read('../../../api/src/application/ide/siteHosting.ts')).toMatch(new RegExp(`'${label}'`));
  });
});
