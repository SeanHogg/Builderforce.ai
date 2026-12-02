import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TenantRole } from '../../domain/shared/types';
import { assetsFromFormData } from '../ide/publishStaticSite';
import type { RouteReplay } from './routeReplay';
import {
  buildPublishForm,
  MAX_PUBLISH_ASSETS,
  SITE_DEPLOY_TOOLS,
} from './siteDeployToolCatalog';

const request = vi.fn();
const replayStub: RouteReplay = (req) => request(req);

function ctx(extra: Record<string, unknown> = {}) {
  return {
    db: {} as never,
    tenantId: 42,
    projects: {} as never,
    tasks: {} as never,
    env: { JWT_SECRET: 'secret' } as never,
    role: TenantRole.OWNER,
    replay: replayStub,
    ...extra,
  };
}

const tool = (name: string) => SITE_DEPLOY_TOOLS.find((t) => t.tool === name)!;
const b64 = (s: string) => btoa(s);

beforeEach(() => {
  request.mockReset();
  request.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
});

describe('SITE_DEPLOY_TOOLS', () => {
  it('exposes exactly the deploy tools, with the three writers marked mutating', () => {
    expect(SITE_DEPLOY_TOOLS.map((t) => t.tool)).toEqual([
      'site.deploy_targets', 'site.status', 'site.publish', 'site.releases',
      'site.restore_release', 'site.deploy_runs', 'site.redeploy_worker',
    ]);
    expect(SITE_DEPLOY_TOOLS.filter((t) => t.mutates).map((t) => t.tool)).toEqual([
      'site.publish', 'site.restore_release', 'site.redeploy_worker',
    ]);
  });

  it('refuses every mutating tool for an agent identity', async () => {
    const agent = ctx({ agentRef: 'agent:1' });
    const calls: Array<[string, Record<string, unknown>]> = [
      ['site.publish', { projectId: 1, assets: [{ path: 'index.html', contentBase64: b64('x') }] }],
      ['site.restore_release', { projectId: 1, versionToken: 'v1' }],
      ['site.redeploy_worker', { projectId: 1, sha: 'abcdef1' }],
    ];
    for (const [name, args] of calls) {
      await expect(tool(name).run(agent, args)).rejects.toThrow('needs a person');
    }
    expect(request).not.toHaveBeenCalled();
  });

  it('replays site.publish as multipart without a JSON content-type', async () => {
    await tool('site.publish').run(ctx(), {
      projectId: 7, subdomain: 'demo', assets: [{ path: 'index.html', contentBase64: b64('<h1>hi</h1>') }],
    });
    const req = request.mock.calls[0]![0] as Request;
    expect(new URL(req.url).pathname).toBe('/api/ide/projects/7/publish');
    expect(req.headers.get('content-type')).toMatch(/^multipart\/form-data/);
    const form = await req.formData();
    expect(form.get('subdomain')).toBe('demo');
  });

  it('validates the version token and sha before replaying', async () => {
    await expect(tool('site.restore_release').run(ctx(), { projectId: 1, versionToken: '../x' })).rejects.toThrow('versionToken');
    await expect(tool('site.redeploy_worker').run(ctx(), { projectId: 1, sha: 'zz' })).rejects.toThrow('sha');
    expect(request).not.toHaveBeenCalled();
  });

  it('replays restore to the encoded release path', async () => {
    await tool('site.restore_release').run(ctx(), { projectId: 3, versionToken: 'abc_1' });
    const req = request.mock.calls[0]![0] as Request;
    expect(req.method).toBe('POST');
    expect(new URL(req.url).pathname).toBe('/api/ide/projects/3/site/releases/abc_1/restore');
  });
});

describe('buildPublishForm', () => {
  const asset = (path: string) => ({ path, contentBase64: b64('x') });

  it('strips a leading slash and round-trips through assetsFromFormData', () => {
    const form = buildPublishForm({ assets: [asset('/index.html'), asset('assets/app.js')] });
    expect(assetsFromFormData(form).map((a) => a.path)).toEqual(['index.html', 'assets/app.js']);
  });

  it.each([['..'], ['a/../b'], ['a\\b'], ['']])('rejects path %j', (path) => {
    expect(() => buildPublishForm({ assets: [asset(path)] })).toThrow('valid dist-relative path');
  });

  it('rejects duplicates, empty input and bad base64', () => {
    expect(() => buildPublishForm({ assets: [asset('a.js'), asset('/a.js')] })).toThrow('duplicated');
    expect(() => buildPublishForm({ assets: [] })).toThrow('non-empty');
    expect(() => buildPublishForm({ assets: [{ path: 'a.js', contentBase64: '***' }] })).toThrow('not valid base64');
  });

  it('enforces the file-count and total-size caps', () => {
    const many = Array.from({ length: MAX_PUBLISH_ASSETS + 1 }, (_, i) => asset(`f${i}.js`));
    expect(() => buildPublishForm({ assets: many })).toThrow('limited to');
    const big = btoa('a'.repeat(1024 * 1024));
    const heavy = Array.from({ length: 21 }, (_, i) => ({ path: `b${i}.bin`, contentBase64: big }));
    expect(() => buildPublishForm({ assets: heavy })).toThrow('MiB');
  });
});
