import { describe, expect, it, vi } from 'vitest';
import { reserveTicketRepoBranch, ticketBranchNameAvoiding, TICKET_BRANCH_SUFFIX_LIMIT } from './commitFileAsPendingChange';

describe('ticketBranchNameAvoiding (GAP-W10)', () => {
  it('uses the canonical name when free', () => {
    expect(ticketBranchNameAvoiding(7, new Set())).toBe('builderforce/task-7');
  });
  it('suffixes when a human already created the branch', () => {
    expect(ticketBranchNameAvoiding(7, new Set(['builderforce/task-7', 'builderforce/task-7-2']))).toBe('builderforce/task-7-3');
  });
  it('refuses when every suffix is taken', () => {
    const taken = new Set(['builderforce/task-7']);
    for (let n = 2; n <= TICKET_BRANCH_SUFFIX_LIMIT; n++) taken.add(`builderforce/task-7-${n}`);
    expect(() => ticketBranchNameAvoiding(7, taken)).toThrow(/refusing/);
  });
});


it('reserves and pins a suffixed branch without writing to the human-owned ref', async () => {
  const create = vi.fn()
    .mockResolvedValueOnce(Response.json({ message: 'Reference already exists' }, { status: 422 }))
    .mockResolvedValueOnce(Response.json({ ref: 'refs/heads/builderforce/task-7-2' }, { status: 201 }));
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return create(url, init);
    return Response.json({ object: { sha: 'fixture-sha' } });
  });
  vi.stubGlobal('fetch', fetcher);
  const set = vi.fn(() => ({ where: () => ({ returning: async () => [{ branch: 'builderforce/task-7-2' }] }) }));
  const db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ branch: null }] }) }) }),
    update: () => ({ set }),
  };
  try {
    await expect(reserveTicketRepoBranch(db as never, 1, 7, {
      provider: 'github', host: null, owner: 'fixture', repo: 'sample', token: 'fake',
      branch: 'builderforce/task-7', base: 'main', repoId: 'repo', segmentId: null, projectId: 8,
    })).resolves.toMatchObject({ ok: true, ctx: { branch: 'builderforce/task-7-2', branchPinned: true } });
    expect(create.mock.calls.map(([, init]) => JSON.parse(init.body).ref)).toEqual([
      'refs/heads/builderforce/task-7', 'refs/heads/builderforce/task-7-2',
    ]);
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ gitBranch: 'builderforce/task-7-2' }));
  } finally {
    vi.unstubAllGlobals();
  }
});
