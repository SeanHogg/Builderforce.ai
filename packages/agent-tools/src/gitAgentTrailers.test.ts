import { expect, it } from 'vitest';
import { AUTHOR_END, COMMIT_MARK, PARENT_SEP, parseRecentCommits } from './node-git-history.js';

it('regression: explicit agent trailers survive the recent-commit projection without changing its title or paths', () => {
  const header = COMMIT_MARK + 'abc' + PARENT_SEP + 'base|2026-12-01|A Person' + AUTHOR_END + 'Add a route' + AUTHOR_END + 'agent1' + PARENT_SEP + 'agent2';
  expect(parseRecentCommits(header + '\napi.ts')).toEqual([{ sha: 'abc', parent: 'base', at: '2026-12-01', author: 'A Person', title: 'Add a route', paths: ['api.ts'], agentIds: ['agent1', 'agent2'] }]);
});
