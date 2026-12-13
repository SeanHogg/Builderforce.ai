import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManifestSource } from '../workspace/manifestSource';

const cached = vi.hoisted(() => vi.fn());
vi.mock('../../infrastructure/cache/readThroughCache', () => ({ getOrSetCached: cached }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { sessionWorkforceOrgOf } from './sessionWorkforceOrg';

const env = {} as never;
const manifest = JSON.stringify({ name: 'App', agents: { content: { role: 'writer', tools: ['canvas.objects.add'] } }, capabilities: { workforce: { autonomy: 'autonomous', approvals: ['canvas.objects.delete'] } } });

function source(text: string | null): ManifestSource {
  return { head: async () => ({ projectId: 9, path: 'builderforce.json', version: 'etag-1' }), read: async () => text };
}

describe('sessionWorkforceOrgOf', () => {
  // A block body: an arrow that RETURNS the mock would hand it to vitest as the teardown, which then calls it with no args.
  beforeEach(() => { cached.mockReset().mockImplementation(async (_env: unknown, _key: string, load: () => Promise<unknown>) => load()); });

  it('reads the stored manifest through the port: agents, their tools, autonomy and approvals, cached by the manifest etag', async () => {
    const org = await sessionWorkforceOrgOf(env, source(manifest), 7, 's1');
    expect(org).toMatchObject({ autonomy: 'autonomous', approvals: ['canvas.objects.delete'], agents: [{ id: 'content', tools: ['canvas.objects.add'] }] });
    // The ONE cached session manifest (shared with the schedule's declared grants), not an org-specific copy.
    expect(cached.mock.calls[0]![1]).toBe('session-manifest:9:builderforce.json:etag-1');
  });

  it('grants nothing (null) when there is no manifest, no agents, or an unreadable file', async () => {
    expect(await sessionWorkforceOrgOf(env, { head: async () => null, read: async () => null }, 7, 's1')).toBeNull();
    expect(await sessionWorkforceOrgOf(env, source(JSON.stringify({ name: 'App' })), 7, 's1')).toBeNull();
    expect(await sessionWorkforceOrgOf(env, source('{ not json'), 7, 's1')).toBeNull();
  });
});
