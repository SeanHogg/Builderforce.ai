import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { LOCALE_ENTRY_ROOTS, config, middleware } from './middleware';
import { LEGACY_CREATION_ROUTE_PARAM } from '@/lib/canvas/legacyCreationRoute';
import workflowsPage from './app/workflows/page';

describe('legacy Create redirects', () => {
  it.each([
    ['/ide', '/create', 'build'],
    ['/ide/dashboard', '/create', 'build'],
    ['/ide/123/editor', '/create/build/123', null],
  ])('forwards %s with route attribution and the original search', async (source, pathname, filter) => {
    const response = await middleware(new NextRequest(`https://builderforce.ai${source}?project=42`));
    expect(response.status).toBe(307);
    const target = new URL(response.headers.get('location')!);
    expect(target.pathname).toBe(pathname);
    expect(target.searchParams.get('filter')).toBe(filter);
    expect(target.searchParams.get('project')).toBe('42');
    expect(target.searchParams.get(LEGACY_CREATION_ROUTE_PARAM)).toBe('/ide');
  });

  it('regression: an /ide/<ref> with an encoded character is decoded once, not double-encoded', async () => {
    const response = await middleware(new NextRequest('https://builderforce.ai/ide/my%20app/editor'));
    expect(response.headers.get('location')).toContain('/create/build/my%20app');
    expect(response.headers.get('location')).not.toContain('%2520');
  });

  it('regression: an /ide/<ref> with a malformed escape lands on the library instead of a 500', async () => {
    const response = await middleware(new NextRequest('https://builderforce.ai/ide/%E0%A4%A/editor'));
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('location')!).pathname).toBe('/create');
  });

  it.each([
    [{ project: ['42', '99'], projectId: '7' }, 42],
    [{ projectId: '7' }, 7],
  ])('forwards the Workflows page with project scope from %o', async (searchParams, projectId) => {
    await expect(workflowsPage({
      searchParams: Promise.resolve({ ...searchParams, filter: 'build' }),
    })).rejects.toMatchObject({
      digest: expect.stringContaining(`/create?filter=workflow&project=${projectId}&_fromCreateRoute=%2Fworkflows`),
    });
  });
});

describe('retired Studio redirects', () => {
  const BOARD = '3edb71de-fa23-41f5-9871-54839a9e1192';

  it.each([
    ['/studio', '/create'],
    ['/studio/project/42', '/create/build/42'],
    ['/studio/local', '/create/local'],
    [`/studio/${BOARD}`, `/create/${BOARD}`],
  ])('regression: %s is a permanent redirect to %s, query kept', async (source, pathname) => {
    const response = await middleware(new NextRequest(`https://builderforce.ai${source}?board=${BOARD}&surface=app`));
    expect(response.status).toBe(308);
    const target = new URL(response.headers.get('location')!);
    expect(target.pathname).toBe(pathname);
    expect(target.searchParams.get('board')).toBe(BOARD);
    expect(target.searchParams.get('surface')).toBe('app');
  });

  it('regression: studio.builderforce.ai answers 301 to the canvas on the apex', async () => {
    const root = await middleware(new NextRequest('https://studio.builderforce.ai/'));
    expect(root.status).toBe(301);
    expect(new URL(root.headers.get('location')!).href).toBe('https://builderforce.ai/create');
    const deep = await middleware(new NextRequest('https://studio.builderforce.ai/studio/project/7'));
    expect(deep.status).toBe(301);
    expect(new URL(deep.headers.get('location')!).href).toBe('https://builderforce.ai/create/build/7');
  });

  it('regression: studio.builderforce.ai still serves its auth callback — no 301, so its state cookie survives', async () => {
    const callback = await middleware(new NextRequest('https://studio.builderforce.ai/auth/callback?code=x&state=y'));
    expect(callback.status).not.toBe(301);
    expect(callback.headers.get('location')).toBeNull();
  });

  it('regression: a /studio/<id> redirect keeps REPEATED query parameters in order', async () => {
    const response = await middleware(new NextRequest(`https://builderforce.ai/studio/${BOARD}?objects=a&objects=b&objects=c&surface=board`));
    expect(response.status).toBe(308);
    const target = new URL(response.headers.get('location')!);
    expect(target.pathname).toBe(`/create/${BOARD}`);
    expect(target.searchParams.getAll('objects')).toEqual(['a', 'b', 'c']);
    expect(target.searchParams.get('surface')).toBe('board');
  });

  it('regression: a malformed escape under /studio redirects to the library, never a 500', async () => {
    const response = await middleware(new NextRequest('https://builderforce.ai/studio/project/%E0%A4%A'));
    expect(response.status).toBe(308);
    expect(new URL(response.headers.get('location')!).pathname).toBe('/create');
  });

  it('regression: an encoded //host under /studio stays a same-origin canvas path', async () => {
    const response = await middleware(new NextRequest('https://builderforce.ai/studio/%2F%2Fevil.com'));
    const target = new URL(response.headers.get('location')!);
    expect(target.origin).toBe('https://builderforce.ai');
    expect(target.pathname.startsWith('/create/')).toBe(true);
  });

  it('regression: the middleware matcher still runs on /studio paths, so these redirects keep firing', () => {
    // `:path*` matches zero segments too, so this one entry covers the bare `/studio` as well.
    expect(config.matcher).toContain('/studio/:path*');
  });

  it('keeps the canvas isolated without a Studio rule', async () => {
    const response = await middleware(new NextRequest('https://builderforce.ai/create/local'));
    expect(response.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
  });
});

it('routes a localized device work link to the standalone page', async () => {
  const response = await middleware(new NextRequest('https://builderforce.ai/de/work/local'));
  expect(new URL(response.headers.get('x-middleware-rewrite')!).pathname).toBe('/work/local');
  expect(response.cookies.get('NEXT_LOCALE')?.value).toBe('de');
  expect(response.headers.get('location')).toBeNull();
});

/**
 * `LOCALE_ENTRY_ROOTS` (middleware) and `run_worker_first` (wrangler.toml) must name the
 * same marketing entry pages: a root missing from the wrangler list is answered by the
 * assets layer and never reaches middleware, so it silently loses locale detection.
 */
describe('locale entry roots vs wrangler run_worker_first', () => {
  const toml = readFileSync(join(__dirname, '..', 'wrangler.toml'), 'utf8');
  const list = /run_worker_first\s*=\s*\[([\s\S]*?)\n\]/.exec(toml)?.[1] ?? '';
  const patterns = [...list.replace(/^\s*#.*$/gm, '').matchAll(/"([^"]+)"/g)].map((m) => m[1]!);

  it('lists every locale entry root explicitly', () => {
    for (const root of LOCALE_ENTRY_ROOTS) expect(patterns, root).toContain(`/${root}`);
  });

  it('lists no root-level path that is not a locale entry root', () => {
    const roots = patterns
      .filter((p) => !p.startsWith('!') && p !== '/' && !p.endsWith('/*'))
      .map((p) => p.slice(1))
      .sort();
    expect(roots).toEqual([...LOCALE_ENTRY_ROOTS].sort());
  });

  it('adds children for /blog and /compare only', () => {
    const children = patterns.filter((p) => p.endsWith('/*') && !p.startsWith('!')).sort();
    expect(children).toEqual(['/blog/*', '/compare/*']);
  });
});
