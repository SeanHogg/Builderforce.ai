import { describe, expect, it } from 'vitest';
import { selectToolsForTurn, type ToolSchemaLike } from '../../src/policy/tools/selectTools.js';

const tool = (name: string): ToolSchemaLike => ({ type: 'function', function: { name, description: '', parameters: {} } });
const names = (tools: readonly ToolSchemaLike[]) => tools.map((t) => t.function!.name!);

describe('required tools: one rule on every surface', () => {
  const catalog = ['t0', 't1', 't2', 't3', 't4', 't5'].map(tool);

  it('regression: required tools above the limit are capped to it, in catalog order, with default options', () => {
    // Before, only the Brain held its required set to the limit (`capRequired`); every other surface advertised all of them.
    const sel = selectToolsForTurn(catalog, { limit: 2, required: ['t4', 't1', 't3'] });
    expect(names(sel.tools)).toEqual(['t1', 't3']);
  });

  it('keeps every required tool when they fit the limit, ahead of any backfill', () => {
    const sel = selectToolsForTurn(catalog, { limit: 3, required: ['t5', 't4'] });
    expect(names(sel.tools)).toEqual(['t0', 't4', 't5']);
  });
});
