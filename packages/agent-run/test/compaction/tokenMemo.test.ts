/**
 * The compaction estimator's memo (`tokenMemo.ts`): every count equals the uncached count, and an unchanged row or tool list is
 * serialized once, not once per turn.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunMessage } from '../../src/contract.js';
import { compactMessages, foldRows, toolsTokensOf } from '../../src/policy/compaction/index.js';
import { packRowOf } from '../../src/policy/compaction/fold.js';
import { defaultEstimateTokens, tokensOf } from '../../src/policy/compaction/pack.js';
import { toHandoffView, toPackRow, toRunRow, transcriptTokens } from '../../src/policy/compaction/rows.js';

function transcript(turns: number): RunMessage[] {
  const rows: RunMessage[] = [{ role: 'system', content: 'You are a coding agent.' }, { role: 'user', content: 'Fix the bug in parser.ts', task: true }];
  for (let i = 0; i < turns; i += 1) {
    rows.push({ role: 'assistant', content: '', toolCalls: [{ id: `c${i}`, name: 'read_file', arguments: JSON.stringify({ path: `src/f${i}.ts` }) }] });
    rows.push({ role: 'tool', toolCallId: `c${i}`, content: `export const v${i} = ${i};\n`.repeat(5) });
    if (i % 3 === 0) rows.push({ role: 'assistant', content: 'thinking', parts: [{ type: 'thinking', thinking: `step ${i}` } as never] });
  }
  return rows;
}

const tools = Array.from({ length: 12 }, (_, i) => ({ type: 'function', function: { name: `tool_${i}`, description: `Tool ${i}`, parameters: { type: 'object', properties: { a: { type: 'string' } } } } }));

afterEach(() => vi.restoreAllMocks());

describe('tokenMemo', () => {
  it('regression: transcriptTokens equals the uncached hand-off count, also after a row is rewritten in place', () => {
    const rows = transcript(20);
    expect(transcriptTokens(rows)).toBe(tokensOf(rows.map(toHandoffView), defaultEstimateTokens));
    expect(transcriptTokens(rows)).toBe(tokensOf(rows.map(toHandoffView), defaultEstimateTokens));
    rows[3]!.content = 'x'.repeat(9_000);
    rows[2]!.toolCalls = [{ id: 'c0', name: 'read_file', arguments: '{"path":"a/much/longer/path/than/before.ts"}' }];
    expect(transcriptTokens(rows)).toBe(tokensOf(rows.map(toHandoffView), defaultEstimateTokens));
  });

  it('counts an unchanged transcript without serializing a row again', () => {
    const rows = transcript(30);
    transcriptTokens(rows);
    const stringify = vi.spyOn(JSON, 'stringify');
    transcriptTokens(rows);
    expect(stringify).not.toHaveBeenCalled();
    rows.push({ role: 'assistant', content: '', toolCalls: [{ id: 'n', name: 'edit_file', arguments: '{}' }] });
    transcriptTokens(rows);
    expect(stringify).toHaveBeenCalledTimes(1);
  });

  it('regression: toolsTokensOf equals the estimate of the whole list, and a changed schema is counted again', () => {
    expect(toolsTokensOf(tools)).toBe(defaultEstimateTokens(JSON.stringify(tools)));
    expect(toolsTokensOf([...tools])).toBe(defaultEstimateTokens(JSON.stringify(tools)));
    const changed = [...tools.slice(0, 5), { ...tools[5]!, function: { ...tools[5]!.function, description: 'A much longer description '.repeat(20) } }, ...tools.slice(6)];
    expect(toolsTokensOf(changed)).toBe(defaultEstimateTokens(JSON.stringify(changed)));
    expect(toolsTokensOf(tools.slice(0, 7))).toBe(defaultEstimateTokens(JSON.stringify(tools.slice(0, 7))));
    expect(toolsTokensOf([])).toBe(0);
    expect(toolsTokensOf(undefined)).toBe(0);
  });

  it('serializes a per-turn copy of the same schemas once', () => {
    toolsTokensOf(tools);
    const stringify = vi.spyOn(JSON, 'stringify');
    for (let turn = 0; turn < 5; turn += 1) toolsTokensOf([...tools]);
    expect(stringify).not.toHaveBeenCalled();
  });

  it('regression: packRowOf is toPackRow, and a rewritten row is rebuilt', () => {
    const rows = transcript(4);
    for (const row of rows) expect(packRowOf(row)).toEqual(toPackRow(row));
    const first = packRowOf(rows[3]!);
    expect(packRowOf(rows[3]!)).toBe(first);
    rows[3]!.content = 'rewritten';
    expect(packRowOf(rows[3]!)).not.toBe(first);
    expect(packRowOf(rows[3]!)).toEqual(toPackRow(rows[3]!));
  });

  it('regression: foldRows over the same rows gives the same result as an uncached compaction, turn after turn', async () => {
    const rows = transcript(40);
    const options = { maxTokens: 1_500, reserveOutputTokens: 0, tools };
    const reference = await compactMessages(rows.map(toPackRow) as unknown as Array<Record<string, unknown>>, options);
    for (let turn = 0; turn < 3; turn += 1) {
      const folded = await foldRows(rows, options);
      expect(folded.result).toEqual(reference);
      expect(folded.messages).toEqual(reference.messages.map(toRunRow));
    }
    const fits = { maxTokens: 1_000_000, reserveOutputTokens: 0 };
    const untouched = await foldRows(rows, fits);
    expect(untouched.result.compacted).toBe(false);
    expect(untouched.messages.map((m) => m.content)).toEqual(rows.map((m) => m.content));
  });

  it('a transcript that fits is folded again without rebuilding or serializing any row', async () => {
    const rows = transcript(50);
    const fits = { maxTokens: 1_000_000, reserveOutputTokens: 0 };
    await foldRows(rows, fits);
    const stringify = vi.spyOn(JSON, 'stringify');
    const again = await foldRows(rows, fits);
    expect(again.result.compacted).toBe(false);
    expect(stringify).not.toHaveBeenCalled();
  });
});
