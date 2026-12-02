import { describe, expect, it, vi } from 'vitest';
import { maybeHandlePreviewIngress, PREVIEW_COOKIE, previewCookieEntry, previewCookieHeader, previewCookieUpgrade } from './previewIngress';

import type { Env } from '../../env';
import { mintPreviewToken } from './previewToken';
import { PREVIEW_HOST } from '../../domain/shared/previewHosts';
import { touchPreviewSession } from './previewSessions';
import { taskIdForRolloutExecution } from './sandbox/executionRolloutTask';
import { buildDatabase } from '../../infrastructure/database/connection';

vi.mock('./sandbox/executionRolloutTask', () => ({ taskIdForRolloutExecution: vi.fn() }));
vi.mock('../../infrastructure/database/connection', () => ({ buildDatabase: vi.fn() }));
vi.mock('./previewSessions', () => ({ touchPreviewSession: vi.fn() }));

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
    for (const req of [request(other), request('file.js', other), request('file.js'), request(token.slice(0, -1))]) {
      expect((await maybeHandlePreviewIngress(env, req))?.status).toBe(404);
    }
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
  vi.mocked(taskIdForRolloutExecution).mockImplementation(async (_, id) => id === 42 ? 91 : 92);
  const env = { JWT_SECRET: 'test', PREVIEW_INGRESS_TASKS: '91',
    AGENT_CONTAINER: { idFromName, get: () => ({ fetch: async () => new Response('preview') }) } } as unknown as Env;
  const request = (token: string) => new Request('https://' + PREVIEW_HOST + '/' + token + '/?taskId=91', {
    headers: { host: PREVIEW_HOST, 'x-task-id': '91' },
  });
  expect((await maybeHandlePreviewIngress(env, request('invalid')))?.status).toBe(404);
  expect(taskIdForRolloutExecution).not.toHaveBeenCalled();
  const wrong = await mintPreviewToken(env.JWT_SECRET, 43, Date.now() / 1000);
  expect((await maybeHandlePreviewIngress(env, request(wrong)))?.status).toBe(404);
  expect(idFromName).not.toHaveBeenCalled();
  const right = await mintPreviewToken(env.JWT_SECRET, 42, Date.now() / 1000);
  expect((await maybeHandlePreviewIngress(env, request(right)))?.status).toBe(200);
  expect(taskIdForRolloutExecution).toHaveBeenCalledWith(db, 42, 'share_token');
  expect(idFromName).toHaveBeenCalledWith('exec:42');
});
