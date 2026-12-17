import { describe, expect, it } from 'vitest';
import { brainRunTask } from './webAdapter';

describe('brainRunTask lineage', () => {
  it('records a sub-agent\'s parent, depth and owner on its dispatch (Web and VSIX)', () => {
    const lineage = { ownerKey: 7, ownerRunId: 'owner-run', ownerName: 'Ada Lovelace', depth: 1 };
    expect(brainRunTask({ request: 'look', req: { lineage } as never }).dispatch)
      .toEqual({ source: 'subagent', parentRunId: 'owner-run', depth: 1, owner: 'Ada Lovelace' });
    expect(brainRunTask({ request: 'look', req: { lineage: { ...lineage, ownerRunId: undefined } } as never }).dispatch)
      .toMatchObject({ parentRunId: '7' });
  });

  it('a top-level chat run carries no lineage', () => {
    expect(brainRunTask({ request: 'hi', req: {} as never }).dispatch).toEqual({ source: 'chat' });
  });
});
