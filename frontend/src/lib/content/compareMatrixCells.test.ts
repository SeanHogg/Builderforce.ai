import { describe, expect, it } from 'vitest';
import { arenaColumns, COMPARE_ARENAS, matrixColumns } from './compare';
import { withSharedCells } from './compareMatrixCells';

const categories: { id: string; rows: { feature: string; values: Record<string, string> }[] }[] = [
  { id: 'a', rows: [{ feature: 'F', values: { builderforce: 'us', cursor: 'both vendors', other: 'x' } }] },
];

describe('withSharedCells', () => {
  it('fills a split column from the column it shares cells with', () => {
    const out = withSharedCells(categories, [{ key: 'windsurf', label: 'Windsurf', cellsFrom: 'cursor' }]);
    expect(out[0]!.rows[0]!.values.windsurf).toBe('both vendors');
    expect(out[0]!.rows[0]!.values.cursor).toBe('both vendors');
  });

  it('returns the categories untouched when no column shares cells', () => {
    expect(withSharedCells(categories, [{ key: 'cursor', label: 'Cursor' }])).toBe(categories);
  });

  it('does not mutate its input', () => {
    withSharedCells(categories, [{ key: 'windsurf', label: 'Windsurf', cellsFrom: 'cursor' }]);
    expect(categories[0]!.rows[0]!.values).not.toHaveProperty('windsurf');
  });
});

describe('arena columns', () => {
  const agentic = COMPARE_ARENAS.find((a) => a.key === 'agentic')!;
  const gateway = COMPARE_ARENAS.find((a) => a.key === 'gateway')!;

  it('regression: Cursor and Windsurf are two columns, and Windsurf shares Cursor\'s capability cells', () => {
    expect(matrixColumns(agentic).map((c) => c.key)).toEqual(expect.arrayContaining(['cursor', 'windsurf']));
    expect(agentic.priced!.find((c) => c.key === 'windsurf')!.cellsFrom).toBe('cursor');
    expect(agentic.competitors.find((c) => c.key === 'cursor')!.label).toBe('Cursor');
  });

  it('keeps priced-only gateway vendors out of the capability matrix but on the price table and leaf pages', () => {
    const priced = ['requesty', 'vercelAiGateway', 'cloudflareAiGateway', 'notDiamond'];
    expect(matrixColumns(gateway).map((c) => c.key)).not.toEqual(expect.arrayContaining(priced));
    expect(arenaColumns(gateway).map((c) => c.key)).toEqual(expect.arrayContaining(priced));
  });
});
