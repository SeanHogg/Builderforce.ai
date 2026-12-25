/**
 * The transcript's no-mutation contract (`RunMessage`, `contractModel.ts`): the objects a row holds (its tool calls, its parts, its
 * meta) and the tool schemas are never edited in place; a change replaces the object. The per-row and per-schema memos rely on it.
 *
 * Pinned here instead of freezing rows in the kernel: the kernel's own `rewriteRow` REASSIGNS a row's `content` (allowed, and seen by
 * every memo), so a row cannot be frozen whole, and the transcript's entry points are not this module's. Every held object below is
 * deep-frozen, so any path that wrote one in place would throw (ES modules run in strict mode) instead of leaving a memo stale.
 */
import { describe, expect, it } from 'vitest';
import type { ToolSchema } from '@builderforce/agent-tools';
import type { RunMessage } from '../../src/contract.js';
import { menuIndex } from '../../src/kernelMenu.js';
import { rewriteRow } from '../../src/kernelHelpers.js';
import { compactMessages, foldRows, toolsTokensOf } from '../../src/policy/compaction/index.js';
import { packRowOf } from '../../src/policy/compaction/fold.js';
import { defaultEstimateTokens, tokensOf } from '../../src/policy/compaction/pack.js';
import { toHandoffView, toPackRow, transcriptTokens } from '../../src/policy/compaction/rows.js';
import { REPORT_BLOCKER_TOOL } from '../../src/policy/guards/forced/blocker.js';

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const inner of Object.values(value)) deepFreeze(inner);
    Object.freeze(value);
  }
  return value;
}

/** Rows whose held objects are frozen; the row objects themselves stay writable, as the kernel's `rewriteRow` needs. */
function frozenTranscript(turns: number): RunMessage[] {
  const rows: RunMessage[] = [{ role: 'system', content: 'You are a coding agent.' }, { role: 'user', content: 'Fix the parser', task: true, meta: deepFreeze({ at: 1 }) }];
  for (let i = 0; i < turns; i += 1) {
    rows.push({ role: 'assistant', content: '', toolCalls: deepFreeze([{ id: `c${i}`, name: 'read_file', arguments: JSON.stringify({ path: `f${i}.ts` }) }]) });
    rows.push({ role: 'tool', toolCallId: `c${i}`, content: `export const v${i} = ${i};\n`.repeat(40) });
    if (i % 4 === 0) rows.push({ role: 'assistant', content: 'thinking', parts: deepFreeze([{ type: 'thinking' as const, thinking: `step ${i}` }]) });
  }
  return rows;
}

const frozenSchemas = deepFreeze(Array.from({ length: 8 }, (_, i) => ({ type: 'function', function: { name: `tool_${i}`, description: `Tool ${i}`, parameters: { type: 'object', properties: {} } } })));

describe('the no-mutation contract', () => {
  it('regression: counting, packing, masking, folding and eliding never edit a held object in place', async () => {
    const rows = frozenTranscript(60);
    expect(transcriptTokens(rows)).toBe(tokensOf(rows.map(toHandoffView), defaultEstimateTokens));
    for (const row of rows) expect(packRowOf(row)).toEqual(toPackRow(row));
    expect(toolsTokensOf(frozenSchemas)).toBe(defaultEstimateTokens(JSON.stringify(frozenSchemas)));
    for (const options of [
      { maxTokens: 100_000_000, reserveOutputTokens: 0, tools: frozenSchemas, maskObservationsAfterTurns: 2 },
      { maxTokens: 3_000, reserveOutputTokens: 0, tools: frozenSchemas },
      { maxTokens: 3_000, reserveOutputTokens: 0, tools: frozenSchemas, maskObservationsAfterTurns: 2 },
    ]) {
      const folded = await foldRows(rows, options, async () => 'SUMMARY');
      expect(folded.result.compacted).toBe(true);
      void folded.messages;
    }
    // A huge tool row over the budget: whether it is packed away or shortened by the truncation fallback, a copy is made.
    const huge = [rows[0]!, rows[1]!, rows[2]!, { ...rows[3]!, content: 'x'.repeat(40_000) }, { role: 'user' as const, content: 'go on' }];
    const elided = await compactMessages(huge.map(packRowOf) as unknown as Array<Record<string, unknown>>, { maxTokens: 2_000, reserveOutputTokens: 0 });
    expect(elided.compacted).toBe(true);
  });

  it('regression: the step menu index reads a frozen menu and frozen schemas', () => {
    const menu: readonly ToolSchema[] = Object.freeze([...(frozenSchemas as unknown as ToolSchema[]), REPORT_BLOCKER_TOOL]);
    const index = menuIndex(menu);
    expect(index.blocker).toBe(true);
    expect(index.names.has('tool_3')).toBe(true);
  });

  it('regression: rewriteRow REPLACES the content field and leaves the held objects as they were', () => {
    const rows = frozenTranscript(2);
    const tool = rows[3]!;
    const before = transcriptTokens(rows);
    rewriteRow(tool, { ok: true, data: 'y'.repeat(2_000) }, false);
    expect(transcriptTokens(rows)).toBe(tokensOf(rows.map(toHandoffView), defaultEstimateTokens));
    expect(transcriptTokens(rows)).not.toBe(before);
    expect(packRowOf(tool)).toEqual(toPackRow(tool));
    expect(Object.isFrozen(rows[2]!.toolCalls)).toBe(true);
  });
});
