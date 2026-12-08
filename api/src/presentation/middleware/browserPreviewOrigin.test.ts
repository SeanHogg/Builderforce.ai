import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import {
  BROWSER_PREVIEW_RELAY_URL, browserPreviewOrigin, handleBrowserPreviewOrigin, type PreviewOriginOptions,
} from './browserPreviewOrigin';
import type { DotnetBundleBucket } from './dotnetBundleRoute';
import { appOrigins } from '../../application/shared/appOrigins';
import { CSP_REPORT_URL } from '../../application/runtime/workerCsp';
import {
  DEFAULT_WORKER_EGRESS_POLICY, mintWorkerEgressPolicyId, normalizeDeclaredOrigin, resolveWorkerEgressPolicy,
} from '../../application/runtime/workerEgressPolicy';

const CORS = 'https://builderforce.ai,https://www.builderforce.ai';
const SECRET = 'test-secret';
const APP_ID = 'app:42:0123456789abcdef';
const APP_KEY = '96c02ff6106da114d069c7a8eff3c26a'; // previewOriginKey('42', APP_ID)
const APP_HOST = `${APP_KEY}-preview.builderforce.ai`;
const OTHER_KEY = 'ffffffffffffffffffffffffffffffff';
const WORKERS = ['process-worker.js', 'python-worker.js', 'php-worker.js', 'dotnet-worker.js', 'rust-worker.js'] as const;
const REPORTING = `bfwc-csp="${CSP_REPORT_URL}"`;
// Production: the app's own origins, never local dev ones.
const FRAME_ANCESTORS = `frame-ancestors ${appOrigins(CORS, false).join(' ')}`;
const RELAY_SW = { mode: 'relay', report: CSP_REPORT_URL };
const OPTIONS: PreviewOriginOptions = { corsOrigins: CORS, secret: SECRET, perAppOrigins: true };

async function outcome(url: string, options: Partial<PreviewOriginOptions> = {}, method = 'GET') {
  return handleBrowserPreviewOrigin(new Request(url, { method }), { ...OPTIONS, ...options });
}

/** The response served here (throws when the request was passed on or not a preview host's). */
async function get(url: string, options: Partial<PreviewOriginOptions> = {}, method = 'GET'): Promise<Response> {
  const result = await outcome(url, options, method);
  if (result?.kind !== 'response') throw new Error(`not answered here: ${url}`);
  return result.response;
}

/** `directive` → its source list, from a CSP header. */
function directives(csp: string): Map<string, string[]> {
  return new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).map(([name, ...sources]) => [name!, sources]));
}

const mint = (origins: string[] = ['https://api.example.com'], applicationId = APP_ID) =>
  mintWorkerEgressPolicyId(SECRET, { tenantId: 7, projectId: 42, applicationId, origins });

const documentCsp = (host: string) => [
  "default-src 'self' https://esm.sh",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https: https://esm.sh",
  "style-src 'self' 'unsafe-inline' blob: data: https: https://esm.sh",
  "img-src 'self' data: blob: https: https://esm.sh",
  "font-src 'self' data: https: https://esm.sh",
  "media-src 'self' data: blob: https: https://esm.sh",
  `connect-src 'self' ws://${host} wss://${host} blob: data: https://esm.sh`,
  "frame-src 'self' blob:",
  "form-action 'self' https://esm.sh",
  "worker-src 'self' blob:",
  FRAME_ANCESTORS,
  'report-to bfwc-csp',
].join('; ');

function expectDocumentHeaders(res: Response, host: string) {
  expect(res.headers.get('content-security-policy')).toBe(documentCsp(host));
  expect(res.headers.get('reporting-endpoints')).toBe(REPORTING);
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('origin-agent-cluster')).toBe('?1');
}

describe.each([['the shared host', 'preview.builderforce.ai'], ['an app host', APP_HOST]])('preview origin files on %s', (_label, host) => {
  it('serves relay.html with exactly the contract headers, framable only by the app', async () => {
    const res = await get(`https://${host}/__bfwc/relay.html`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    expect(res.headers.get('content-security-policy')).toBe(
      "default-src 'none'; script-src 'unsafe-inline'; worker-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; "
      + FRAME_ANCESTORS,
    );
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('origin-agent-cluster')).toBe('?1');
    expect(res.headers.get('cache-control')).toBe('no-store, no-transform');
    expect(res.headers.get('cross-origin-embedder-policy')).toBe('credentialless');
    expect(res.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(await res.text()).toContain('bfwc:relay-ready');
  });

  it('serves sw.js in relay mode, reporting to the platform, with exactly the contract headers', async () => {
    const res = await get(`https://${host}/__bfwc/sw.js?${new URLSearchParams(RELAY_SW)}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/javascript');
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; connect-src 'self'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect((await res.text()).length).toBeGreaterThan(100);
  });

  it("serves sw.js carrying the runtime's own CDN and the platform report endpoint without a policy", async () => {
    const query = new URLSearchParams({ mode: 'relay', egress: 'https://esm.sh', report: CSP_REPORT_URL });
    expect((await get(`https://${host}/__bfwc/sw.js?${query}`)).status).toBe(200);
  });

  // The runtime's module cache (webcontainers >= the cdn key) names the package CDN's origins as `cdn`: every
  // Studio preview registered this URL and got a 403 while the gate treated `cdn` as an unknown key.
  it('regression: serves sw.js carrying the cdn the runtime caches modules from, within the egress', async () => {
    const query = new URLSearchParams({ mode: 'relay', egress: 'https://esm.sh', cdn: 'https://esm.sh', report: CSP_REPORT_URL });
    expect((await get(`https://${host}/__bfwc/sw.js?${query}`)).status).toBe(200);
  });

  // Served, but with `connect-src 'self'`: the worker's own fetch() of every esm.sh module was refused by its CSP,
  // so a Studio preview loaded no React at all. The cdn the gate accepted must reach the worker's connect-src.
  it("regression: names the cdn in sw.js's own connect-src, and nothing else of the egress", async () => {
    const query = new URLSearchParams({ mode: 'relay', egress: 'https://esm.sh', cdn: 'https://esm.sh', report: CSP_REPORT_URL });
    const csp = (await get(`https://${host}/__bfwc/sw.js?${query}`)).headers.get('content-security-policy');
    expect(csp).toBe("default-src 'none'; connect-src 'self' https://esm.sh");
  });

  it('regression: changes the sw.js body when the CSP changes so installed workers are replaced', async () => {
    const cdnQuery = new URLSearchParams({ ...RELAY_SW, egress: 'https://esm.sh', cdn: 'https://esm.sh' });
    const cdnUrl = `https://${host}/__bfwc/sw.js?${cdnQuery}`;
    const [withCdn, withoutCdn, head] = await Promise.all([
      get(cdnUrl),
      get(`https://${host}/__bfwc/sw.js?${new URLSearchParams(RELAY_SW)}`),
      get(cdnUrl, {}, 'HEAD'),
    ]);
    const script = await withCdn.text();
    expect(script).not.toBe(await withoutCdn.text());
    expect(script.endsWith("// csp: default-src 'none'; connect-src 'self' https://esm.sh\n")).toBe(true);
    expect(head.body).toBeNull();
  });

  it.each([
    ['a cdn outside the egress', { egress: 'https://esm.sh', cdn: 'https://evil.example' }],
    ['a cdn with no egress', { cdn: 'https://esm.sh' }],
    ['a malformed cdn origin', { egress: 'https://esm.sh', cdn: "'unsafe-inline'" }],
    ['a duplicated cdn origin', { egress: 'https://esm.sh', cdn: 'https://esm.sh https://esm.sh' }],
  ])('regression: refuses sw.js with %s (403, document headers)', async (_case, params) => {
    const res = await get(`https://${host}/__bfwc/sw.js?${new URLSearchParams({ ...RELAY_SW, ...params })}`);
    expect(res.status).toBe(403);
    expectDocumentHeaders(res, host);
  });

  it('regression: refuses sw.js with a repeated cdn', async () => {
    const query = new URLSearchParams({ mode: 'relay', egress: 'https://esm.sh', cdn: 'https://esm.sh', report: CSP_REPORT_URL });
    expect((await get(`https://${host}/__bfwc/sw.js?${query}&cdn=https%3A%2F%2Fevil.example`)).status).toBe(403);
  });

  it.each([
    ['egress no policy grants', { egress: 'https://esm.sh https://api.example.com' }],
    ['a malformed egress source', { egress: "https://esm.sh 'unsafe-inline'" }],
    ['another report endpoint', { report: 'https://evil.example/report' }],
    ['an unverifiable policy', { policy: 'garbage' }],
    ['a mode other than relay', { mode: 'same-origin' }],
    ['no report endpoint', { report: '' }],
    ['a report endpoint on a preview host', { report: 'https://preview.builderforce.ai/api/runtime/csp-report' }],
    // Preview code can re-register sw.js with any query: report-only would switch its own CSP off.
    ['csp=report-only', { csp: 'report-only' }],
    ['csp=enforce (no csp key is ever granted)', { csp: 'enforce' }],
    ['a query key the gate does not know', { future: '1' }],
  ])('refuses sw.js with %s (403, document headers)', async (_case, params) => {
    const res = await get(`https://${host}/__bfwc/sw.js?${new URLSearchParams({ ...RELAY_SW, ...params })}`);
    expect(res.status).toBe(403);
    expectDocumentHeaders(res, host);
  });

  // The gate reads the first value of a key; the worker must never see a second one it did not check.
  it.each([
    ['a repeated egress', '&egress=https%3A%2F%2Fevil.example'],
    ['a repeated egress equal to the first', '&egress=https%3A%2F%2Fesm.sh'],
    ['a repeated mode', '&mode=relay'],
    ['a repeated report', `&report=${encodeURIComponent(CSP_REPORT_URL)}`],
  ])('regression: refuses sw.js with %s (403, document headers)', async (_case, repeat) => {
    const query = new URLSearchParams({ mode: 'relay', egress: 'https://esm.sh', report: CSP_REPORT_URL });
    expect((await get(`https://${host}/__bfwc/sw.js?${query}`)).status).toBe(200);
    const res = await get(`https://${host}/__bfwc/sw.js?${query}${repeat}`);
    expect(res.status).toBe(403);
    expectDocumentHeaders(res, host);
  });

  // The worker REPLACES the app's own framing controls with the `ancestors` its URL carries: only the pages the platform
  // itself lets frame a preview may be named, or a same-site page (evil.builderforce.ai) could frame it.
  it('serves sw.js naming only frame ancestors the platform vouches for', async () => {
    const sw = (ancestors: string, options: Partial<PreviewOriginOptions> = {}) =>
      get(`https://${host}/__bfwc/sw.js?${new URLSearchParams({ ...RELAY_SW, ancestors })}`, options);
    expect((await sw('https://builderforce.ai')).status).toBe(200);
    expect((await sw('https://builderforce.ai https://www.builderforce.ai')).status).toBe(200);
    expect((await sw('HTTPS://Builderforce.ai')).status).toBe(200);
    // local dev origins are vouched for only in development
    expect((await sw('http://localhost:3000', { environment: 'development' })).status).toBe(200);
  });

  it.each([
    ['an origin the platform does not vouch for', 'https://evil.example'],
    ['a same-site published site', 'https://evil.builderforce.ai'],
    ['a vouched origin beside an unvouched one', 'https://builderforce.ai https://evil.builderforce.ai'],
    ['a wildcard', '*'],
    ['a keyword', "'self'"],
    ['an injected directive', 'https://builderforce.ai;script-src'],
    ['a comma', 'https://builderforce.ai,https://evil.example'],
    ['a duplicate', 'https://builderforce.ai https://builderforce.ai'],
    ['more than eight entries', Array.from({ length: 9 }, () => 'https://builderforce.ai').join(' ')],
    ['a local dev origin in production', 'http://localhost:3000'],
  ])('regression: refuses sw.js with ancestors naming %s (403, document headers)', async (_case, ancestors) => {
    const res = await get(`https://${host}/__bfwc/sw.js?${new URLSearchParams({ ...RELAY_SW, ancestors })}`);
    expect(res.status).toBe(403);
    expectDocumentHeaders(res, host);
  });

  it('regression: refuses sw.js that names ancestors twice, even when both are vouched for', async () => {
    const query = `${new URLSearchParams({ ...RELAY_SW, ancestors: 'https://builderforce.ai' })}&ancestors=${encodeURIComponent('https://www.builderforce.ai')}`;
    expect((await get(`https://${host}/__bfwc/sw.js?${query}`)).status).toBe(403);
  });

  it.each(WORKERS)('serves %s with the contract worker CSP and its reporting endpoint', async (name) => {
    const res = await get(`https://${host}/__bfwc/${name}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/javascript');
    expect(res.headers.get('reporting-endpoints')).toBe(REPORTING);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const d = directives(res.headers.get('content-security-policy')!);
    expect(d.get('default-src')).toEqual(["'none'"]);
    expect(d.get('script-src')!.slice(0, 4)).toEqual(["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'", 'blob:']);
    expect(d.get('worker-src')).toEqual(["'self'", 'blob:']);
    expect(d.get('report-to')).toEqual(['bfwc-csp']);
    const connect = d.get('connect-src')!;
    expect(connect).toEqual(expect.arrayContaining([
      'https://registry.npmjs.org', 'https://cdn.jsdelivr.net', 'https://files.pythonhosted.org',
      'https://api.nuget.org', 'https://globalcdn.nuget.org',
      'https://github.com', 'https://api.github.com', 'https://codeload.github.com',
      'https://raw.githubusercontent.com', 'https://objects.githubusercontent.com',
    ]));
    expect(connect).not.toContain("'self'");
    expect(connect).not.toContain('https://www.nuget.org');
    expect(connect.join(' ')).not.toMatch(/crates\.io|\*/);
    // No platform origin, ever: only the .NET Worker gets a path-scoped `/dotnet/` source.
    const platform = connect.filter((source) => source.includes('builderforce.ai'));
    expect(platform).toEqual(name === 'dotnet-worker.js'
      ? [...new Set([`https://${host}/dotnet/`, 'https://preview.builderforce.ai/dotnet/'])]
      : []);
    expect(d.get('script-src')!.filter((source) => source.includes('builderforce.ai'))).toEqual(platform);
  });

  it('answers HEAD without a body', async () => {
    const res = await get(`https://${host}/__bfwc/process-worker.js`, {}, 'HEAD');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
  });

  it('serves the .NET runtime bundle with the preview document headers', async () => {
    const bucket = {
      head: async () => null,
      get: async (key: string) => (key === 'webcontainers/dotnet/2026.11.5/manifest.json'
        ? { body: new Response('{}').body, size: 2, httpEtag: '"e"' }
        : null),
    } as unknown as DotnetBundleBucket;
    const res = await get(`https://${host}/dotnet/2026.11.5/manifest.json`, { dotnetBundle: bucket });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/json/);
    expect(res.headers.get('etag')).toBe('"e"');
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expectDocumentHeaders(res, host);
    const missing = await get(`https://${host}/dotnet/2026.11.5/nope.wasm`, { dotnetBundle: bucket });
    expect(missing.status).toBe(404);
    expectDocumentHeaders(missing, host);
  });

  it('never resolves an inherited name or an unknown script', async () => {
    for (const path of ['/__bfwc/constructor', '/__bfwc/__proto__', '/__bfwc/other.js']) {
      const result = await outcome(`https://${host}${path}`);
      if (result?.kind === 'response') expect(result.response.status).toBe(404);
      else expect(result?.kind).toBe('pass');
    }
  });
});

describe('per-policy worker CSP on an app host (W10 control 6)', () => {
  it('a policy minted for the app applies its declared origins to its Workers on its own origin', async () => {
    const { policy, originKey } = await mint();
    expect(originKey).toBe(APP_KEY);
    for (const name of WORKERS) {
      const csp = (await get(`https://${APP_HOST}/__bfwc/${name}?policy=${encodeURIComponent(policy)}`)).headers.get('content-security-policy')!;
      const d = directives(csp);
      expect(d.get('connect-src')).toContain('https://api.example.com');
      expect(d.get('script-src')).toContain('https://api.example.com');
    }
  });

  it('the same policy is the default on the shared host and on another app host', async () => {
    const { policy } = await mint();
    const query = `?policy=${encodeURIComponent(policy)}`;
    const defaultCsp = (await get(`https://${APP_HOST}/__bfwc/process-worker.js`)).headers.get('content-security-policy');
    for (const host of ['preview.builderforce.ai', `${OTHER_KEY}-preview.builderforce.ai`]) {
      const csp = (await get(`https://${host}/__bfwc/process-worker.js${query}`)).headers.get('content-security-policy')!;
      expect(csp).not.toContain('example');
    }
    expect(defaultCsp).not.toContain('example');
  });

  it('serves sw.js only when its policy verifies for this host and its egress is within the grant', async () => {
    const { policy } = await mint();
    const sw = (host: string, egress: string) =>
      get(`https://${host}/__bfwc/sw.js?${new URLSearchParams({ mode: 'relay', policy, egress, report: CSP_REPORT_URL })}`);
    expect((await sw(APP_HOST, 'https://esm.sh https://api.example.com')).status).toBe(200);
    expect((await sw(APP_HOST, 'https://esm.sh')).status).toBe(200);
    expect((await sw(APP_HOST, 'https://esm.sh https://api.example.com https://evil.example')).status).toBe(403);
    expect((await sw(`${OTHER_KEY}-preview.builderforce.ai`, 'https://esm.sh')).status).toBe(403);
    expect((await sw('preview.builderforce.ai', 'https://esm.sh')).status).toBe(403);
    const unsigned = await get(`https://${APP_HOST}/__bfwc/sw.js?${new URLSearchParams({ ...RELAY_SW, egress: 'https://esm.sh https://api.example.com' })}`);
    expect(unsigned.status).toBe(403);
  });

  it('binds to the exact app host: port, trailing-dot and lookalike hosts resolve to the default', async () => {
    const { policy } = await mint();
    for (const host of [`${APP_HOST}:443`, `${APP_HOST}.`, `${APP_HOST}.evil.com`, `x${APP_HOST}`, `${APP_KEY}-preview.builderforce.ai.evil.com`]) {
      expect(await resolveWorkerEgressPolicy(SECRET, policy, host)).toBe(DEFAULT_WORKER_EGRESS_POLICY);
    }
    // Lookalike and trailing-dot hosts are not preview hosts at all: the rest of the worker answers them.
    expect(await outcome(`https://${APP_HOST}.evil.com/__bfwc/process-worker.js?policy=${policy}`)).toBeNull();
    expect(await outcome(`https://${APP_HOST}./__bfwc/process-worker.js?policy=${policy}`)).toBeNull();
    // A URL's host is lowercased by parsing: an uppercase Host is the same origin, as in the browser.
    const upper = await get(`https://${APP_HOST.toUpperCase()}/__bfwc/process-worker.js?policy=${encodeURIComponent(policy)}`);
    expect(upper.headers.get('content-security-policy')).toContain('https://api.example.com');
  });

  it('refuses to sign a platform, IP, local or non-origin entry', async () => {
    for (const bad of ['https://preview.builderforce.ai', 'https://api.builderforce.ai', 'https://127.0.0.1', 'https://localhost',
      'http://api.example.com', 'https://*.example.com', 'https://api.example.com/path', 'https://user@api.example.com']) {
      expect(normalizeDeclaredOrigin(bad)).toBeNull();
      await expect(mint([bad])).rejects.toThrow();
    }
  });
});

describe('everything else on a preview host', () => {
  it('an app host answers anything but its files with a 404 carrying the document headers — never the API', async () => {
    for (const path of ['/', '/api/auth/me', '/index.html']) {
      const res = await get(`https://${APP_HOST}${path}`);
      expect(res.status).toBe(404);
      expectDocumentHeaders(res, APP_HOST);
    }
  });

  it('with PREVIEW_PER_APP_ORIGINS off, an app host serves nothing (404, document headers); the shared host is unchanged', async () => {
    const off = { perAppOrigins: false };
    const relay = await get(`https://${APP_HOST}/__bfwc/relay.html`, off);
    expect(relay.status).toBe(404);
    expectDocumentHeaders(relay, APP_HOST);
    expect((await get(BROWSER_PREVIEW_RELAY_URL, off)).status).toBe(200);
  });

  it('the shared host passes other requests on (the container ingress), with only nosniff and Origin-Agent-Cluster to apply', async () => {
    const result = await outcome('https://preview.builderforce.ai/abc.123.sig/index.html');
    expect(result).toEqual({ kind: 'pass', headers: { 'X-Content-Type-Options': 'nosniff', 'Origin-Agent-Cluster': '?1' } });
    expect((await outcome(BROWSER_PREVIEW_RELAY_URL, {}, 'POST'))?.kind).toBe('pass');
  });

  it('answers every /dotnet/ request itself: another method is a 405, never passed to the ingress', async () => {
    for (const host of ['preview.builderforce.ai', APP_HOST]) {
      const res = await get(`https://${host}/dotnet/2026.11.5/manifest.json`, {}, 'POST');
      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toBe('GET, HEAD');
    }
  });

  it('lets only the relay\'s sw.js be registered as a service worker', async () => {
    const asWorker = { headers: { 'Service-Worker': 'script' } };
    for (const name of ['process-worker.js', 'relay.html']) {
      const res = await handleBrowserPreviewOrigin(new Request(`https://preview.builderforce.ai/__bfwc/${name}`, asWorker), OPTIONS);
      expect(res?.kind === 'response' && res.response.status).toBe(403);
    }
    const sw = await handleBrowserPreviewOrigin(
      new Request(`https://preview.builderforce.ai/__bfwc/sw.js?${new URLSearchParams(RELAY_SW)}`, asWorker), OPTIONS,
    );
    expect(sw?.kind === 'response' && sw.response.status).toBe(200);
  });

  it('frames only the app: never "*" (even with open CORS), and local dev origins only in development', async () => {
    const csp = async (options: Partial<PreviewOriginOptions>) =>
      (await get(BROWSER_PREVIEW_RELAY_URL, options)).headers.get('content-security-policy')!;
    expect(await csp({ corsOrigins: '*' })).not.toContain('*');
    expect(await csp({})).not.toContain('localhost');
    expect(await csp({ environment: 'development' })).toContain('http://localhost:3000');
  });

  it('accepts only the exact report endpoints of the API hosts: never a published site or a preview host', async () => {
    const sw = (report: string, options: Partial<PreviewOriginOptions> = {}) =>
      get(`https://preview.builderforce.ai/__bfwc/sw.js?${new URLSearchParams({ mode: 'relay', report })}`, options);
    const staging = 'https://api-staging.builderforce.ai/api/runtime/csp-report';
    expect((await sw(staging)).status).toBe(403);
    expect((await sw(staging, { cspReportHosts: 'api-staging.builderforce.ai' })).status).toBe(200);
    expect((await sw('https://my-site.builderforce.ai/api/runtime/csp-report')).status).toBe(403);
    expect((await sw(`https://${APP_HOST}/api/runtime/csp-report`)).status).toBe(403);
    expect((await sw('https://api.builderforce.ai/api/runtime/other')).status).toBe(403);
    expect((await sw('https://api.builderforce.ai.evil.com/api/runtime/csp-report')).status).toBe(403);
  });

  it('leaves every other host to the rest of the worker', async () => {
    expect(await outcome('https://api.builderforce.ai/__bfwc/relay.html')).toBeNull();
    expect(await outcome('https://builderforce.ai/__bfwc/process-worker.js')).toBeNull();
  });

  it('the middleware heads the ingress\'s answers without touching their CSP or CORP', async () => {
    const app = new Hono<{ Bindings: { CORS_ORIGINS: string; JWT_SECRET: string } }>();
    app.use('*', browserPreviewOrigin as never);
    app.get('*', (c) => c.text('dev server', 200, { 'Content-Security-Policy': "default-src 'self'", 'Cross-Origin-Resource-Policy': 'same-origin' }));
    const env = { CORS_ORIGINS: CORS, JWT_SECRET: SECRET };
    const res = await app.request('https://preview.builderforce.ai/tok/index.html', {}, env);
    expect(await res.text()).toBe('dev server');
    expect(res.headers.get('content-security-policy')).toBe("default-src 'self'");
    expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('origin-agent-cluster')).toBe('?1');
    const elsewhere = await app.request('https://api.builderforce.ai/x', {}, env);
    expect(elsewhere.headers.get('content-security-policy')).toBe("default-src 'self'");
    // App hosts are gated by PREVIEW_PER_APP_ORIGINS (unset here: off).
    expect((await app.request(`https://${APP_HOST}/__bfwc/relay.html`, {}, env)).status).toBe(404);
  });
});

describe('preview training extension', () => {
  it.each(['preview.builderforce.ai', APP_HOST])('serves only the trusted frontend asset on %s', async (host) => {
    const upstream = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('export const loaded = true;', {
      headers: { 'Content-Type': 'application/javascript; charset=UTF-8' },
    }));
    try {
      const url = `https://${host}/__bfwc/torch-extension.js?untrusted=ignored`;
      const res = await get(url);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('export');
      expect(upstream).toHaveBeenCalledWith('https://builderforce.ai/runtime-assets/torch-extension.js',
        { method: 'GET', redirect: 'manual' });
      expect((await get(url, {}, 'POST')).status).toBe(405);
      const registration = await handleBrowserPreviewOrigin(new Request(url, { headers: { 'Service-Worker': 'script' } }), OPTIONS);
      expect(registration?.kind === 'response' && registration.response.status).toBe(403);
      upstream.mockResolvedValueOnce(new Response('<html>', { headers: { 'Content-Type': 'text/html' } }));
      expect((await get(url)).status).toBe(502);
      // Regression: an unreachable upstream was an uncaught rejection (a 500), not the 502 the page handles.
      upstream.mockRejectedValueOnce(new TypeError('network down'));
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        expect((await get(url)).status).toBe(502);
      } finally {
        warn.mockRestore();
      }
    } finally {
      upstream.mockRestore();
    }
  });
});
