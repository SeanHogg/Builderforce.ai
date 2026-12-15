import { expect, it } from 'vitest';
import { replayWorldHistory, worldAt } from './replayHistory.js';
import { PROTOCOL_VERSION, type ProtocolBody } from './protocol.js';

it('regression: historical attribution uses isolated protocol events, with no guessed identities or live asks', () => {
  const commit = { sha: 'abc1234', title: 'Write handler', at: '2026-12-01', refs: ['src:api::a.ts', 'src:api::b.ts'] };
  expect(replayWorldHistory([{ ...commit, author: 'Person' } as typeof commit]).agents).toEqual([]);
  const result = replayWorldHistory([{ ...commit, agentIds: ['acp:123', 'acp:123'] }]);
  expect(result.agents).toHaveLength(1);
  expect(result.agents[0]).toMatchObject({ id: 'acp:123', focus: commit.refs[1], runs: 1 });
  expect(result.files.map(file => file.path)).toEqual(commit.refs);
  expect(result.asks).toEqual([]);
});

it('worldAt folds only the events at or before the cursor: a later join is absent, an ask answered later is still pending', () => {
  let seq = 0;
  const at = (ts: number, body: ProtocolBody) => ({ ...body, v: PROTOCOL_VERSION, ts, seq: ++seq, stream: 'hub' });
  const log = [
    at(10, { type: 'agent.joined', agentId: 'a', role: 'Lead', source: 'chat' }),
    at(20, { type: 'agent.waiting', agentId: 'a', askId: 'k', kind: 'question', question: 'Ship?', options: [] }),
    at(30, { type: 'agent.joined', agentId: 'b', role: 'Helper', source: 'chat' }),
    at(40, { type: 'agent.answered', askId: 'k' }),
  ];
  const then = worldAt(log, 25);
  expect(then.agents.map(agent => agent.id)).toEqual(['a']);
  expect(then.asks.map(ask => ask.id)).toEqual(['k']);
  const now = worldAt(log, 50);
  expect(now.agents.map(agent => agent.id).sort()).toEqual(['a', 'b']);
  expect(now.asks).toEqual([]);
  expect(worldAt(log.slice(2), 50, then)).toEqual(now);
});
