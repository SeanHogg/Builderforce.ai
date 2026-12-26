import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

/*
 * regression: a person who had used the Canvas could open their boards with no network and could not start a new one: `/create/new`
 * was kept only when it had itself been visited, and answered with the offline page. Opening a board now warms it.
 */

const ORIGIN = 'https://builderforce.ai';
const BOARD = '0f8fad5b-d9cb-469f-a165-70867728950e';
const SHARED = '/_next/static/chunks/shared.js';
const OWN = '/_next/static/chunks/app/create/new/page.js';

/** A fresh worker with in-memory caches and a network that can be switched off. */
function boot() {
  const listeners = new Map<string, (event: unknown) => void>();
  const stores = new Map<string, Map<string, Response>>();
  const keyOf = (r: { url: string } | string) => (typeof r === 'string' ? new URL(r, ORIGIN).href : r.url);
  const store = (name: string) => stores.get(name) ?? stores.set(name, new Map()).get(name)!;
  const downloaded: string[] = [];
  let online = true;
  const network = vi.fn(async (request: { url: string }) => {
    if (!online) throw new TypeError('Failed to fetch');
    const { pathname } = new URL(request.url);
    if (pathname === '/create/new') return new Response(`new board <script src="${SHARED}"></script><script src="${OWN}"></script>`);
    if (pathname === '/create/local') return new Response(`shell <script src="${SHARED}"></script>`);
    return new Response(`html:${pathname}`);
  });
  const warn = vi.fn();
  runInNewContext(readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8'), {
    URL, Request, Response, fetch: network, console: { warn },
    caches: {
      open: async (name: string) => ({
        match: async (r: { url: string } | string) => store(name).get(keyOf(r))?.clone(),
        put: async (r: { url: string } | string, res: Response) => { store(name).set(keyOf(r), res); },
        addAll: async (paths: string[]) => { for (const path of paths) { if (path.startsWith('/_next/')) downloaded.push(path); store(name).set(keyOf(path), new Response(path)); } },
      }),
      match: async (r: { url: string } | string, o?: { cacheName?: string }) => (o?.cacheName ? store(o.cacheName).get(keyOf(r))?.clone() : undefined),
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
    },
    self: { location: { origin: ORIGIN }, clients: { claim: vi.fn() }, skipWaiting: vi.fn(), addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener) },
  });
  /** One request, and everything the worker keeps itself alive for after answering it. */
  const send = async (path: string, headers: Record<string, string> = {}) => {
    const kept: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    const rsc = headers.RSC === '1';
    listeners.get('fetch')!({
      request: { method: 'GET', mode: rsc ? 'cors' : 'navigate', url: ORIGIN + path, headers: { get: (name: string) => headers[name] ?? null } },
      respondWith: (p: Promise<Response>) => { answer = p; },
      waitUntil: (p: Promise<unknown>) => { kept.push(p); },
    });
    const response = await answer!;
    await Promise.all(kept);
    return response;
  };
  const install = async () => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.get('install')!({ waitUntil: (p: Promise<unknown>) => { done = p; } });
    await done;
    downloaded.length = 0;
    network.mockClear();
  };
  const asked = (path: string) => network.mock.calls.filter(([request]) => new URL(request.url).pathname === path).length;
  return { send, install, downloaded, asked, warn, setOnline: (value: boolean) => { online = value; } };
}

describe('offline service worker: a new board', () => {
  it.each([[`/create/${BOARD}`, {}], [`/create/local?board=${BOARD}`, {}], [`/create/${BOARD}?_rsc=x`, { RSC: '1' }]])('regression: after %s was opened online, /create/new works with no network', async (path, headers) => {
    const sw = boot();
    await sw.install();
    await sw.send(path, headers);
    sw.setOnline(false);
    expect(await (await sw.send('/create/new')).text()).toContain('new board');
  });

  it('downloads only what the board pages do not share with it, and once', async () => {
    const sw = boot();
    await sw.install();
    await sw.send(`/create/${BOARD}`);
    await sw.send(`/create/${BOARD}`);
    expect(sw.downloaded).toEqual([OWN]);
    expect(sw.asked('/create/new')).toBe(1);
  });

  it('is not downloaded for a visitor who opened no board, a prefetched link included', async () => {
    const sw = boot();
    await sw.install();
    await sw.send('/create');
    await sw.send(`/create/${BOARD}?_rsc=x`, { RSC: '1', 'Next-Router-Prefetch': '1' });
    expect(sw.asked('/create/new')).toBe(0);
  });

  it('says so when it could not be kept, and tries again at the next board', async () => {
    const sw = boot();
    await sw.install();
    sw.setOnline(false);
    await sw.send(`/create/${BOARD}`);
    expect(sw.warn).toHaveBeenCalledTimes(1);
    sw.setOnline(true);
    await sw.send(`/create/${BOARD}`);
    sw.setOnline(false);
    expect(await (await sw.send('/create/new')).text()).toContain('new board');
  });
});
