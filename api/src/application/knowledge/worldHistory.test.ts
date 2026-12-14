import { expect, it, vi } from 'vitest';
import { historyOf } from '@builderforce/agent-tools/knowledge';
import { toHistoryCommit } from './cloudHistoryPort';
import { linkedWorldHistory } from './knowledgeRepoGraph';
import { resolveDefaultRepoForProject } from '../repos/resolveDefaultRepo';
import { resolveRepoCredential } from '../repos/resolveRepoCredential';

vi.mock('../repos/resolveDefaultRepo', () => ({ resolveDefaultRepoForProject: vi.fn() }));
vi.mock('../repos/resolveRepoCredential', () => ({
  resolveRepoCredential: vi.fn(),
  isResolveError: () => false,
}));
vi.mock('../integrations/integrationCredentialSecret', () => ({ integrationCredentialSecret: () => 'test' }));

it('regression: the cloud timeline publishes explicit agent trailers and shared source refs', () => {
  const commit = toHistoryCommit({
    date: '2026-12-14', sha: 'a123456', message: 'Change one file\n\nAgent-Id: build\nBuilderForce-Agent: review\nAgent-Id: build',
  }, [{ path: 'src/app.ts', status: 'added' }]);
  expect(commit.agentIds).toEqual(['build', 'review']);
  expect(historyOf([{ sha: commit.sha!, at: commit.at, title: commit.subject!, paths: commit.paths, agentIds: commit.agentIds! }], 'cloud:repo')[0])
    .toMatchObject({ refs: ['src:cloud:repo::src/app.ts'], agentIds: ['build', 'review'] });
});

it('regression: a different root cannot read the linked repository timeline', async () => {
  vi.mocked(resolveDefaultRepoForProject).mockResolvedValue({ repoId: 'one' } as never);
  vi.mocked(resolveRepoCredential).mockResolvedValue({ repo: { provider: 'github', owner: 'team', repo: 'one' }, token: 'unused' } as never);
  expect(await linkedWorldHistory({} as never, {} as never, 3, 7, 'cloud:two')).toEqual([]);
  expect(resolveDefaultRepoForProject).toHaveBeenCalledWith({}, 3, 7);
});
