import { describe, expect, it } from 'vitest';
import { arenaColumns, COMPARE_ARENAS } from './compare';

describe('arena columns', () => {
  const arena = (key: string) => COMPARE_ARENAS.find((a) => a.key === key)!;

  it('regression: Windsurf is its own capability column, not a copy of Cursor\'s cells', () => {
    const agentic = arena('agentic');
    expect(agentic.competitors.map((c) => c.key)).toEqual(expect.arrayContaining(['cursor', 'windsurf']));
    expect(agentic.priced ?? []).toEqual([]);
  });

  it('regression: the newer gateways are capability columns as well as priced leaves', () => {
    const gateway = arena('gateway');
    const added = ['requesty', 'vercelAiGateway', 'cloudflareAiGateway', 'notDiamond'];
    expect(gateway.competitors.map((c) => c.key)).toEqual(expect.arrayContaining(added));
    expect(arenaColumns(gateway).map((c) => c.key)).toEqual(expect.arrayContaining(added));
  });
});
