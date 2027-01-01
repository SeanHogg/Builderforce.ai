import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';

const h = vi.hoisted(() => ({ report: vi.fn(), snapshot: vi.fn(), resolveRepo: vi.fn(), list: vi.fn() }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: h.report, reportedFallback: vi.fn() }));
vi.mock('../../repos/commitFileAsPendingChange', () => ({ resolveTicketRepoContext: h.resolveRepo }));
vi.mock('../../repos/readRepoContents', () => ({
  listBranchDiff: async () => ({ ok: true, files: [] }),
  listRepoFiles: h.list,
  readRepoFile: async () => ({ ok: false, reason: 'not found' }),
}));
vi.mock('./ideWorkspaceCoding', () => ({
  resolveIdeWorkspaceForRun: async () => ({ bucket: {}, projectId: 34, projectName: 'Brain App' }),
  snapshotIdeWorkspace: h.snapshot,
}));

import { workspaceBlockBody } from '../cloudPrepareDirectives';
import { loadWorkspaceContext } from './workspaceContext';

const load = () => loadWorkspaceContext({} as Env, {} as Db, 'secret', 1, 7);

describe('loadWorkspaceContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.resolveRepo.mockResolvedValue({ ok: false, reason: 'no repo bound to this task' });
  });

  it('regression: a FAILED IDE snapshot is reported and never presented as an empty project', async () => {
    const failure = new Error('R2 list failed');
    h.snapshot.mockRejectedValueOnce(failure);
    const failed = await load();
    expect(h.report).toHaveBeenCalledWith(failure, expect.objectContaining({ operation: 'loadWorkspaceContext' }));
    const failedBlock = workspaceBlockBody(failed, null);
    expect(failedBlock).toContain('**IDE workspace** for **Brain App**');
    expect(failedBlock).toContain('The file listing was unavailable');
    expect(failedBlock).toContain('Call list_files before assuming anything');
    expect(failedBlock).not.toMatch(/no files to edit|contains 0 file|_\(empty\)_/);

    h.report.mockClear();
    h.snapshot.mockResolvedValueOnce({ ide: { projectId: 34, projectName: 'Brain App' }, topLevel: [], fileCount: 0, truncated: false });
    const emptyBlock = workspaceBlockBody(await load(), null);
    expect(h.report).not.toHaveBeenCalled();
    expect(emptyBlock).toContain('which currently contains 0 file(s)');
    expect(emptyBlock).toContain('_(empty)_');
    expect(emptyBlock).not.toContain('unavailable');
  });

  it('regression: a repository listing that returns ok:false is reported, not presented as an empty repository', async () => {
    h.resolveRepo.mockResolvedValue({ ok: true, ctx: { provider: 'github', host: null, owner: 'acme', repo: 'web', token: 't', base: 'main', branch: 'b', repoId: 'r1' } });
    h.list.mockResolvedValueOnce({ ok: false, reason: 'GitHub 502' });
    const failedBlock = workspaceBlockBody(await load(), 'acme/web');
    expect(h.report).toHaveBeenCalledWith(expect.objectContaining({ message: 'GitHub 502' }), expect.objectContaining({ operation: 'listRepoFiles' }));
    expect(failedBlock).toContain('**acme/web** (base `main`).');
    expect(failedBlock).toContain('The file listing was unavailable');
    expect(failedBlock).not.toMatch(/file\(s\)|empty repository/);

    h.report.mockClear();
    h.list.mockResolvedValueOnce({ ok: true, paths: [], truncated: false });
    const emptyBlock = workspaceBlockBody(await load(), 'acme/web');
    expect(h.report).not.toHaveBeenCalled();
    expect(emptyBlock).toContain('which currently contains 0 file(s). Top-level entries:\n\n_(empty repository)_');
  });

  it('regression: a failed repository listing is not cached: the next load reads again, and only that success is reused', async () => {
    h.resolveRepo.mockResolvedValue({ ok: true, ctx: { provider: 'github', host: null, owner: 'acme', repo: 'web', token: 't', base: 'main', branch: 'b', repoId: 'r-uncached' } });
    h.list.mockResolvedValueOnce({ ok: false, reason: 'GitHub 502' });
    h.list.mockResolvedValueOnce({ ok: true, paths: ['src/a.ts'], truncated: false });
    expect((await load()).listingUnavailable).toBe(true);
    const fresh = await load();
    expect(fresh).toMatchObject({ topLevel: ['src/'], fileCount: 1 });
    expect(fresh.listingUnavailable).toBeUndefined();
    expect((await load()).fileCount).toBe(1);
    expect(h.list).toHaveBeenCalledTimes(2);
  });
});
