import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  saveHandler: vi.fn(),
  removeHandler: vi.fn(),
  ensureConversionCollectionsQuietly: vi.fn(async () => {}),
}));

vi.mock('../index', () => ({ saveHandler: h.saveHandler, removeHandler: h.removeHandler }));
vi.mock('./collections', () => ({ ensureConversionCollectionsQuietly: h.ensureConversionCollectionsQuietly }));

import { removeProjectHandler, saveProjectHandler } from './handlerWrites';

const scope = { env: {} as never, db: {} as never, bucket: {} as never, tenantId: 3, projectId: 7 };

beforeEach(() => {
  h.saveHandler.mockReset();
  h.removeHandler.mockReset();
  h.ensureConversionCollectionsQuietly.mockClear();
});

describe('handler authoring keeps conversion collections in line (round 7, M6)', () => {
  it('regression: saving a handler re-syncs the conversion-owned collections, not only Apply/publish', async () => {
    h.saveHandler.mockResolvedValue({ ok: true, path: 'handlers/add-todo.json', spec: {} });
    const doc = { route: '/add', method: 'POST', steps: [] };
    await expect(saveProjectHandler(scope, 'add-todo', doc)).resolves.toMatchObject({ ok: true });
    expect(h.saveHandler).toHaveBeenCalledWith(scope.env, scope.bucket, 7, 'add-todo', doc);
    expect(h.ensureConversionCollectionsQuietly).toHaveBeenCalledWith(scope);
  });

  it('regression: deleting a handler re-syncs them too, so a removed write route closes its collection', async () => {
    h.removeHandler.mockResolvedValue(true);
    await expect(removeProjectHandler(scope, 'srv-post-todos')).resolves.toBe(true);
    expect(h.removeHandler).toHaveBeenCalledWith(scope.env, scope.bucket, 7, 'srv-post-todos');
    expect(h.ensureConversionCollectionsQuietly).toHaveBeenCalledWith(scope);
  });

  it('a refused save or an invalid name changes no collection', async () => {
    h.saveHandler.mockResolvedValue({ ok: false, reason: 'bad', status: 400 });
    h.removeHandler.mockResolvedValue(false);
    await expect(saveProjectHandler(scope, 'x', {})).resolves.toMatchObject({ ok: false, status: 400 });
    await expect(removeProjectHandler(scope, '!!')).resolves.toBe(false);
    expect(h.ensureConversionCollectionsQuietly).not.toHaveBeenCalled();
  });
});
