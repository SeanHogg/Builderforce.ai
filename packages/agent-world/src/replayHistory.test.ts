import { expect, it } from 'vitest';
import { replayWorldHistory } from './replayHistory.js';

it('regression: historical attribution uses isolated protocol events, with no guessed identities or live asks', () => {
  const commit = { sha: 'abc1234', title: 'Write handler', at: '2026-12-01', refs: ['src:api::a.ts', 'src:api::b.ts'] };
  expect(replayWorldHistory([{ ...commit, author: 'Person' } as typeof commit]).agents).toEqual([]);
  const result = replayWorldHistory([{ ...commit, agentIds: ['acp:123', 'acp:123'] }]);
  expect(result.agents).toHaveLength(1);
  expect(result.agents[0]).toMatchObject({ id: 'acp:123', focus: commit.refs[1], runs: 1 });
  expect(result.files.map(file => file.path)).toEqual(commit.refs);
  expect(result.asks).toEqual([]);
});
