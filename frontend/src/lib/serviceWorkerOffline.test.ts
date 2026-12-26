import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

describe('offline service worker', () => {
  it('serves the offline page dependencies from the shell cache', async () => {
    const listeners = new Map<string, (event: any) => void>();
    const precachedUrls: string[] = [];
    const iconResponse = { source: 'shell-cache' };
    const fetchFromNetwork = vi.fn((_request: Request) => Promise.reject(new Error('offline')));

    const caches = {
      open: vi.fn(async (name: string) => ({
        addAll: async (urls: string[]) => {
          if (name.startsWith('bf-shell-')) precachedUrls.push(...urls);
        },
        add: async () => {},
        match: async () => undefined,
        put: vi.fn(),
      })),
      match: vi.fn(async (request: { url?: string } | string, options?: { cacheName?: string }) => {
        const path = typeof request === 'string' ? request : new URL(request.url!).pathname;
        return options?.cacheName?.startsWith('bf-shell-') && path === '/icon-192.png'
          ? iconResponse
          : undefined;
      }),
      keys: vi.fn(async () => []),
      delete: vi.fn(),
    };

    const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
    runInNewContext(source, {
      URL,
      Request,
      Response,
      caches,
      fetch: fetchFromNetwork,
      console: { warn: vi.fn() },
      self: {
        location: { origin: 'https://builderforce.ai' },
        clients: { claim: vi.fn() },
        skipWaiting: vi.fn(),
        addEventListener: (type: string, listener: (event: any) => void) => listeners.set(type, listener),
      },
    });

    let installation!: Promise<unknown>;
    listeners.get('install')!({ waitUntil: (promise: Promise<unknown>) => { installation = promise; } });
    await installation;
    expect(precachedUrls).toEqual(expect.arrayContaining(['/offline.html', '/offline.js', '/icon-192.png']));

    let response!: Promise<unknown>;
    listeners.get('fetch')!({
      request: {
        method: 'GET',
        mode: 'no-cors',
        url: 'https://builderforce.ai/icon-192.png',
      },
      respondWith: (promise: Promise<unknown>) => { response = promise; },
    });

    await expect(response).resolves.toBe(iconResponse);
    expect(fetchFromNetwork.mock.calls.map(([request]) => request.url)).toEqual(['https://builderforce.ai/create/local']);
  });
});

describe('offline service worker: offline-capable routes', () => {
  /** A fresh SW with in-memory caches and a switchable network. */
  function boot() {
    const SHELL_CHUNK = '/_next/static/chunks/app/create/local/page.js';
    const listeners = new Map<string, (event: any) => void>();
    const stores = new Map<string, Map<string, Response>>();
    const keyOf = (r: { url: string } | string) => (typeof r === 'string' ? new URL(r, 'https://builderforce.ai').href : r.url);
    const store = (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      return stores.get(name)!;
    };
    const caches = {
      open: async (name: string) => ({
        match: async (r: any) => store(name).get(keyOf(r)),
        put: async (r: any, res: Response) => { store(name).set(keyOf(r), res); },
        addAll: async (paths: string[]) => {
          for (const path of paths) store(name).set(keyOf(path), new Response(`asset:${path}`));
        },
      }),
      match: async (r: any, o?: { cacheName?: string }) =>
        o?.cacheName ? store(o.cacheName).get(keyOf(r)) : undefined,
      keys: async () => [...stores.keys()],
      delete: async (k: string) => stores.delete(k),
    };
    let online = true;
    let failShellPrecache = false;
    let serverStatus = 200;
    const redirectedPaths = new Set<string>();
    const network = vi.fn(async (req: { url: string }) => {
      if (!online) throw new TypeError('Failed to fetch');
      if (serverStatus !== 200) return new Response('down', { status: serverStatus });
      if (redirectedPaths.has(new URL(req.url).pathname)) {
        // What fetch hands back after following a redirect: a 200 that says it was redirected.
        const followed = new Response(`moved:${req.url}`, { status: 200 });
        Object.defineProperty(followed, 'redirected', { value: true });
        return followed;
      }
      if (req.url.endsWith('/create/local')) {
        if (failShellPrecache) throw new TypeError('shell fetch failed');
        return new Response(`<script src="${SHELL_CHUNK}"></script>`);
      }
      if (req.url.endsWith(SHELL_CHUNK)) return new Response('script', { headers: { 'content-type': 'application/javascript' } });
      return new Response(`html:${req.url}`, { status: 200, headers: { 'Cross-Origin-Opener-Policy': 'same-origin' } });
    });
    const warn = vi.fn();
    const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
    runInNewContext(source, {
      URL, Request, Response, caches, fetch: network, console: { warn },
      self: {
        location: { origin: 'https://builderforce.ai' },
        clients: { claim: vi.fn() },
        skipWaiting: vi.fn(),
        addEventListener: (t: string, l: (event: any) => void) => listeners.set(t, l),
      },
    });
    const request = (path: string, init: { navigate?: boolean; rsc?: boolean } = {}) => ({
      method: 'GET',
      mode: init.navigate ? 'navigate' : 'cors',
      url: `https://builderforce.ai${path}`,
      headers: { get: (n: string) => (init.rsc && n === 'RSC' ? '1' : null) },
    });
    const dispatch = (req: any): Promise<Response> | undefined => {
      let out: Promise<Response> | undefined;
      listeners.get('fetch')!({ request: req, respondWith: (p: Promise<Response>) => { out = p; } });
      return out;
    };
    const install = async () => {
      let installation: Promise<unknown> = Promise.resolve();
      listeners.get('install')!({ waitUntil: (p: Promise<unknown>) => { installation = p; } });
      await installation;
    };
    return {
      stores, dispatch, request, install, warn, SHELL_CHUNK,
      setOnline: (v: boolean) => { online = v; },
      failShell: () => { failShellPrecache = true; },
      setServerStatus: (v: number) => { serverStatus = v; },
      redirect: (path: string) => { redirectedPaths.add(path); },
    };
  }

  const keptKeys = (stores: Map<string, Map<string, Response>>) => [...stores.values()].flatMap((entries) => [...entries.keys()]);
  /** Static-cache writes are fire-and-forget: let them land before reading the stores. */
  const settleWrites = () => new Promise((done) => setTimeout(done, 0));

  it('regression: a /studio RSC or prefetch request is never cached — it is a redirect, not an asset', async () => {
    const sw = boot();
    for (const path of ['/studio?_rsc=x', '/studio/project/7?_rsc=y', '/studio/abc']) {
      // Not handled at all: the browser fetches it, so nothing can be stored.
      expect(sw.dispatch(sw.request(path))).toBeUndefined();
      expect(sw.dispatch(sw.request(path, { rsc: true }))).toBeUndefined();
    }
    expect(keptKeys(sw.stores).some((key) => key.includes('/studio'))).toBe(false);
    // Look-alikes are still ordinary assets.
    await sw.dispatch(sw.request('/studios.png'));
    await settleWrites();
    expect(keptKeys(sw.stores)).toContain('https://builderforce.ai/studios.png');
  });

  it('regression: a static asset answered through a redirect is never cached', async () => {
    const sw = boot();
    sw.redirect('/moved.png');
    const first = await sw.dispatch(sw.request('/moved.png'))!;
    expect(await first.text()).toBe('moved:https://builderforce.ai/moved.png');
    await settleWrites();
    expect(keptKeys(sw.stores)).not.toContain('https://builderforce.ai/moved.png');
    // Offline there is no stale copy of the redirect to answer with.
    sw.setOnline(false);
    const offline = await sw.dispatch(sw.request('/moved.png'))!;
    expect(offline.type).toBe('error');
  });

  it('serves a visited /create page from cache offline, headers intact', async () => {
    const sw = boot();
    await sw.dispatch(sw.request('/create/abc', { navigate: true }));
    sw.setOnline(false);
    const res = await sw.dispatch(sw.request('/create/abc', { navigate: true }))!;
    expect(await res.text()).toBe('html:https://builderforce.ai/create/abc');
    expect(res.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
  });

  it('falls back to /offline.html for an unvisited /create page', async () => {
    const sw = boot();
    sw.setOnline(false);
    const res = await sw.dispatch(sw.request('/create/never', { navigate: true }))!;
    expect(res.status).toBe(503);
  });

  describe('device-board shell', () => {
    const BOARD = '0f8fad5b-d9cb-469f-a165-70867728950e';

    it('precaches the shell on install, and a failed shell fetch does not fail the install', async () => {
      const ok = boot();
      await ok.install();
      expect([...ok.stores.entries()].some(([name, entries]) => name.startsWith('bf-pages-') && entries.has('https://builderforce.ai/create/local'))).toBe(true);
      expect([...ok.stores.entries()].some(([name, entries]) => name.startsWith('bf-static-') && entries.has(`https://builderforce.ai${ok.SHELL_CHUNK}`))).toBe(true);
      const failing = boot();
      failing.failShell();
      await expect(failing.install()).resolves.toBeUndefined();
    });

    it('regression: says so when the shell could not be kept at install', async () => {
      const sw = boot();
      sw.failShell();
      await sw.install();
      expect(sw.warn).toHaveBeenCalledTimes(1);
      expect(sw.warn.mock.calls[0]![0]).toContain('/create/local');
    });

    it('redirects an offline, never-visited /create/<uuid> to the shell with the board id', async () => {
      const sw = boot();
      await sw.install();
      sw.setOnline(false);
      const res = await sw.dispatch(sw.request(`/create/${BOARD}`, { navigate: true }))!;
      expect(res.status).toBe(302);
      expect(res.headers.get('Location')).toBe(`https://builderforce.ai/create/local?board=${BOARD}`);
    });

    it('falls back to the offline page when the shell was never cached', async () => {
      const sw = boot();
      sw.setOnline(false);
      const res = await sw.dispatch(sw.request(`/create/${BOARD}`, { navigate: true }))!;
      expect(res.status).toBe(503);
    });

    it.each(['/create/', '/create/local-'])('preserves the deep-link query for %s bookmarks', async (prefix) => {
      const sw = boot();
      await sw.install();
      sw.setOnline(false);
      const response = await sw.dispatch(sw.request(prefix + BOARD + '?surface=graph&share=1', { navigate: true }));
      expect(response?.headers.get('Location')).toBe('https://builderforce.ai/create/local?surface=graph&share=1&board=' + BOARD);
    });

    it('redirects an unvisited board during a server outage, but passes the 5xx through without a shell', async () => {
      const withShell = boot();
      await withShell.install();
      withShell.setServerStatus(503);
      const redirected = await withShell.dispatch(withShell.request(`/create/${BOARD}`, { navigate: true }))!;
      expect(redirected.status).toBe(302);
      const bare = boot();
      bare.setServerStatus(503);
      const passed = await bare.dispatch(bare.request(`/create/${BOARD}`, { navigate: true }))!;
      expect(passed.status).toBe(503);
      expect(await passed.text()).toBe('down');
    });

    it('never redirects a non-board /create path', async () => {
      const sw = boot();
      await sw.install();
      sw.setOnline(false);
      for (const path of ['/create/build/x', `/create/${BOARD}/extra`, '/create/not-a-uuid']) {
        const res = await sw.dispatch(sw.request(path, { navigate: true }))!;
        expect(await res.clone().text()).toBe('asset:/offline.html');
        expect(res.headers.has('Location')).toBe(false);
      }
    });

    it.each(['/studio/', '/studio/local-'])('regression: an offline %s<uuid> bookmark opens on the canvas device shell, query kept, never cached', async (prefix) => {
      const sw = boot();
      await sw.install();
      sw.setOnline(false);
      const res = await sw.dispatch(sw.request(prefix + BOARD + '?surface=graph', { navigate: true }))!;
      expect(res.status).toBe(302);
      expect(res.headers.get('Location')).toBe('https://builderforce.ai/create/local?surface=graph&board=' + BOARD);
      const kept = [...sw.stores.entries()].flatMap(([, entries]) => [...entries.keys()]);
      expect(kept.some((key) => key.includes('/studio/'))).toBe(false);
    });

    it('lets an online /studio/<uuid> bookmark reach the server, whose permanent redirect answers it', async () => {
      const sw = boot();
      await sw.install();
      const res = await sw.dispatch(sw.request(`/studio/${BOARD}`, { navigate: true }))!;
      expect(await res.text()).toBe(`html:https://builderforce.ai/studio/${BOARD}`);
    });

    it('serves every /create/local?board=<id> from the one bare-path entry', async () => {
      const sw = boot();
      await sw.install();
      sw.setOnline(false);
      const res = await sw.dispatch(sw.request(`/create/local?board=${BOARD}`, { navigate: true }))!;
      expect(await res.text()).toContain(sw.SHELL_CHUNK);
    });
  });

  it('caches RSC payloads per URL and fails the fetch on a miss', async () => {
    const sw = boot();
    await sw.dispatch(sw.request('/create?_rsc=x', { rsc: true }));
    sw.setOnline(false);
    const hit = await sw.dispatch(sw.request('/create?_rsc=x', { rsc: true }))!;
    expect(await hit.text()).toContain('/create?_rsc=x');
    const miss = await sw.dispatch(sw.request('/create/y?_rsc=z', { rsc: true }))!;
    expect(miss.type).toBe('error');
  });

  it('regression: the offline routes are the canvas\'s — a retired /studio page is never kept', async () => {
    const sw = boot();
    await sw.dispatch(sw.request('/create/abc', { navigate: true }));
    await sw.dispatch(sw.request('/studio/abc', { navigate: true }));
    const kept = [...sw.stores.entries()].filter(([name]) => name.startsWith('bf-pages-')).flatMap(([, entries]) => [...entries.keys()]);
    expect(kept).toContain('https://builderforce.ai/create/abc');
    expect(kept).not.toContain('https://builderforce.ai/studio/abc');
  });

  it('regression: the service worker spells the canvas routes the way canvasHost does', async () => {
    const { CANVAS_ROUTE, DEVICE_BOARD_ROUTE } = await import('./canvas/canvasHost');
    const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
    expect(source).toContain(`const OFFLINE_CAPABLE_ROUTES = ['${CANVAS_ROUTE}'];`);
    expect(source).toContain(`const DEVICE_BOARD_SHELL = '${DEVICE_BOARD_ROUTE}';`);
  });

  it('leaves other routes and /api untouched', () => {
    const sw = boot();
    expect(sw.dispatch(sw.request('/api/templates'))).toBeUndefined();
    sw.setOnline(false);
    expect(sw.stores.size).toBe(0);
  });
});
