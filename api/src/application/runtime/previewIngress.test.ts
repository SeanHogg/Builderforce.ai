import { beforeEach, describe, expect, it, vi } from 'vitest';
import { maybeHandlePreviewIngress, PREVIEW_COOKIE, previewCookieEntry, previewCookieHeader, previewCookieUpgrade } from './previewIngress';

import type { Env } from '../../env';
import { mintPreviewToken } from './previewToken';
import { PREVIEW_HOST } from '../../domain/shared/previewHosts';
import { touchPreviewSession } from './previewSessions';
import { executionProjectPublished, previewExecutionRef, PREVIEW_UNPUBLISHED_MESSAGE } from './previewPublished';
import { buildDatabase } from '../../infrastructure/database/connection';

vi.mock('./previewPublished', async (orig) => ({
  ...(await orig<typeof import('./previewPublished')>()),
  previewExecutionRef: vi.fn(),
  executionProjectPublished: vi.fn(),
}));
vi.mock('../../infrastructure/database/connection', () => ({ buildDatabase: vi.fn() }));
vi.mock('./previewSessions', () => ({ touchPreviewSession: vi.fn() }));

/** Execution N belongs to task N + 50 of project 9 in tenant 3; nothing is published unless a test says so. */
beforeEach(() => {
  vi.mocked(previewExecutionRef).mockReset();
  vi.mocked(previewExecutionRef).mockImplementation(async (_env, _db, id) => ({ taskId: id + 50, projectId: 9, tenantId: 3 }));
  vi.mocked(executionProjectPublished).mockReset();
  vi.mocked(executionProjectPublished).mockResolvedValue(false);
  vi.mocked(touchPreviewSession).mockClear();
});

const req = (cookie: string) => new Request('https://preview.builderforce.ai/src/main.tsx', { headers: { cookie } });

describe('preview ingress cookie', () => {
  it('pins the token under the __Host- name without a Domain', () => {
    const header = previewCookieHeader('1.2.abc');
    expect(header).toBe(`__Host-${PREVIEW_COOKIE}=1.2.abc; Path=/; Secure; HttpOnly; SameSite=Lax`);
    expect(header).not.toMatch(/Domain=/i);
  });

  it('reads the __Host- name, still honours the legacy name, and prefers __Host- when both are present', () => {
    expect(previewCookieEntry(req('__Host-bf_preview=new'))).toMatchObject({ value: 'new', legacy: false });
    expect(previewCookieEntry(req('bf_preview=old'))).toMatchObject({ value: 'old', legacy: true });
    expect(previewCookieEntry(req('bf_preview=old; __Host-bf_preview=new'))).toMatchObject({ value: 'new', legacy: false });
    expect(previewCookieEntry(req('other=1'))).toBeNull();
  });

  it('upgrades a legacy-only token to __Host- and expires the legacy cookie; nothing for a __Host- one', () => {
    expect(previewCookieUpgrade(previewCookieEntry(req('bf_preview=1.2.abc')))).toEqual([
      '__Host-bf_preview=1.2.abc; Path=/; Secure; HttpOnly; SameSite=Lax',
      'bf_preview=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0',
    ]);
    expect(previewCookieUpgrade(previewCookieEntry(req('__Host-bf_preview=1.2.abc')))).toEqual([]);
  });
});

describe('preview ingress execution selection', () => {
  it('checks signed URL and cookie tokens against current operator selection on every request', async () => {
    const fetch = vi.fn(async () => new Response('ok'));
    const idFromName = vi.fn((name: string) => name);
    const env = { JWT_SECRET: 'test', PREVIEW_INGRESS_EXECUTIONS: '41', AGENT_CONTAINER: { idFromName, get: () => ({ fetch }) } } as unknown as Env;
    const request = (path: string, cookie?: string) => new Request('https://' + PREVIEW_HOST + '/' + path, {
      headers: { host: PREVIEW_HOST, ...(cookie ? { cookie: '__Host-bf_preview=' + cookie } : {}) },
    });
    const token = await mintPreviewToken(env.JWT_SECRET, 41, Date.now() / 1000);
    const other = await mintPreviewToken(env.JWT_SECRET, 42, Date.now() / 1000);
    // Execution 42's project is not published, and it is not allow-listed.
    for (const req of [request(other), request('file.js', other)]) {
      expect((await maybeHandlePreviewIngress(env, req))?.status).toBe(404);
    }
    // No token at all is a malformed request on every deployment now, not a flag-dependent 404.
    expect((await maybeHandlePreviewIngress(env, request('file.js')))?.status).toBe(400);
    expect((await maybeHandlePreviewIngress(env, request(token.slice(0, -1))))?.status).toBe(400);
    // A token-shaped link that fails verification is refused before any execution lookup.
    const forged = token.slice(0, -1) + (token.endsWith('0') ? '1' : '0');
    expect((await maybeHandlePreviewIngress(env, request(forged)))?.status).toBe(401);
    expect(vi.mocked(previewExecutionRef).mock.calls.map((call) => call[2])).toEqual([42, 42]);
    expect(touchPreviewSession).not.toHaveBeenCalled();
    expect(idFromName).not.toHaveBeenCalled();
    expect((await maybeHandlePreviewIngress(env, request(token)))?.status).toBe(200);
    expect((await maybeHandlePreviewIngress(env, request('file.js', token)))?.status).toBe(200);
    expect(idFromName.mock.calls).toEqual([['exec:41'], ['exec:41']]);
    env.PREVIEW_INGRESS_EXECUTIONS = '42';
    expect((await maybeHandlePreviewIngress(env, request('file.js', token)))?.status).toBe(404);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

it('resolves task selection from the signed execution, never from a request parameter', async () => {
  const idFromName = vi.fn();
  const db = {} as ReturnType<typeof buildDatabase>;
  vi.mocked(buildDatabase).mockReturnValue(db);
  vi.mocked(previewExecutionRef).mockImplementation(async (_env, _db, id) => ({ taskId: id === 42 ? 91 : 92, projectId: 9, tenantId: 3 }));
  const env = { JWT_SECRET: 'test', PREVIEW_INGRESS_TASKS: '91',
    AGENT_CONTAINER: { idFromName, get: () => ({ fetch: async () => new Response('preview') }) } } as unknown as Env;
  const request = (token: string) => new Request('https://' + PREVIEW_HOST + '/' + token + '/?taskId=91', {
    headers: { host: PREVIEW_HOST, 'x-task-id': '91' },
  });
  expect((await maybeHandlePreviewIngress(env, request('invalid')))?.status).toBe(400);
  expect(previewExecutionRef).not.toHaveBeenCalled();
  const wrong = await mintPreviewToken(env.JWT_SECRET, 43, Date.now() / 1000);
  expect((await maybeHandlePreviewIngress(env, request(wrong)))?.status).toBe(404);
  expect(idFromName).not.toHaveBeenCalled();
  const right = await mintPreviewToken(env.JWT_SECRET, 42, Date.now() / 1000);
  expect((await maybeHandlePreviewIngress(env, request(right)))?.status).toBe(200);
  expect(previewExecutionRef).toHaveBeenCalledWith(env, db, 42, 'share_token');
  expect(idFromName).toHaveBeenCalledWith('exec:42');
});

describe('preview ingress — the published gate', () => {
  const setup = () => {
    vi.mocked(buildDatabase).mockReturnValue({} as ReturnType<typeof buildDatabase>);
    const fetch = vi.fn(async () => new Response('app'));
    const env = { JWT_SECRET: 'test', AGENT_CONTAINER: { idFromName: (name: string) => name, get: () => ({ fetch }) } } as unknown as Env;
    const request = (token: string) => new Request('https://' + PREVIEW_HOST + '/' + token + '/', { headers: { host: PREVIEW_HOST } });
    return { env, fetch, request };
  };

  it('proxies a run of a published project with no allow-list at all, scoped to the execution tenant', async () => {
    const { env, fetch, request } = setup();
    vi.mocked(executionProjectPublished).mockResolvedValue(true);
    const token = await mintPreviewToken(env.JWT_SECRET, 77, Date.now() / 1000);
    expect((await maybeHandlePreviewIngress(env, request(token)))?.status).toBe(200);
    expect(executionProjectPublished).toHaveBeenCalledWith(env, expect.anything(), { taskId: 127, projectId: 9, tenantId: 3 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('refuses a run of an unpublished project with the reason in plain words, never reaching the container', async () => {
    const { env, fetch, request } = setup();
    const token = await mintPreviewToken(env.JWT_SECRET, 78, Date.now() / 1000);
    const res = await maybeHandlePreviewIngress(env, request(token));
    expect(res?.status).toBe(404);
    expect(await res?.text()).toBe(PREVIEW_UNPUBLISHED_MESSAGE);
    expect(fetch).not.toHaveBeenCalled();
    expect(touchPreviewSession).not.toHaveBeenCalled();
  });

  it('regression: PREVIEW_INGRESS_ENABLED=true no longer opens ingress for an unpublished project', async () => {
    const { env, fetch, request } = setup();
    (env as unknown as Record<string, string>).PREVIEW_INGRESS_ENABLED = 'true';
    const token = await mintPreviewToken(env.JWT_SECRET, 79, Date.now() / 1000);
    expect((await maybeHandlePreviewIngress(env, request(token)))?.status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is inert without the container binding', async () => {
    const res = await maybeHandlePreviewIngress({ JWT_SECRET: 'test' } as Env, new Request('https://' + PREVIEW_HOST + '/', { headers: { host: PREVIEW_HOST } }));
    expect(res?.status).toBe(404);
    expect(await res?.text()).toBe('Live preview is not enabled.');
  });
});
