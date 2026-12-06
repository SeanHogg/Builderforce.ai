import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ upserts: [] as unknown[], fail: false }));
vi.mock('./vscodeConnections', () => ({
  upsertVscodeConnection: async (_db: unknown, _env: unknown, input: unknown) => {
    if (h.fail) throw new Error('db down');
    h.upserts.push(input);
    return true;
  },
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import {
  EDITOR_MACHINE_HEADER,
  EDITOR_VERSION_HEADER,
  normalizeEditorPresence,
  readEditorPresence,
  recordEditorPresenceFromRequest,
} from './editorPresence';

const headers = (init: Record<string, string>) => new Headers(init);

describe('editor presence', () => {
  it('normalises like /connect: bounded, with a default machine and a null version', () => {
    expect(normalizeEditorPresence(undefined, '')).toEqual({ machineName: 'vscode', extensionVersion: null });
    expect(normalizeEditorPresence('m'.repeat(300), 'v'.repeat(40))).toEqual({ machineName: 'm'.repeat(255), extensionVersion: 'v'.repeat(32) });
  });

  it('reads the editor a request names, and none for a request that names none', () => {
    expect(readEditorPresence(headers({ [EDITOR_MACHINE_HEADER]: 'box', [EDITOR_VERSION_HEADER]: '1.0.0' }))).toEqual({ machineName: 'box', extensionVersion: '1.0.0' });
    expect(readEditorPresence(headers({}))).toBeNull();
  });

  it('regression: a sync pull that names the editor records its connection once, in the caller\'s tenant', async () => {
    h.upserts.length = 0;
    const wrote = await recordEditorPresenceFromRequest({} as never, {} as never, headers({ [EDITOR_MACHINE_HEADER]: 'box', [EDITOR_VERSION_HEADER]: '1.0.0' }), { tenantId: 7, userId: 'u1' });
    expect(wrote).toBe(true);
    expect(h.upserts).toEqual([{ tenantId: 7, userId: 'u1', machineName: 'box', extensionVersion: '1.0.0' }]);
  });

  it('a request naming no editor writes nothing, and a failing write never fails the pull', async () => {
    h.upserts.length = 0;
    expect(await recordEditorPresenceFromRequest({} as never, {} as never, headers({}), { tenantId: 7, userId: 'u1' })).toBe(false);
    expect(h.upserts).toEqual([]);
    h.fail = true;
    await expect(recordEditorPresenceFromRequest({} as never, {} as never, headers({ [EDITOR_MACHINE_HEADER]: 'box' }), { tenantId: 7, userId: 'u1' })).resolves.toBe(false);
    h.fail = false;
  });
});
