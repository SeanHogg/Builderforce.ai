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
import { packRowTokens, runRowTokenCounter } from '../../src/policy/compaction/tokenMemo.js';
import { jsonListChars } from '../../src/jsonListChars.js';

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

// The oracles below never go through a memo: the memory package's own `tokensOf` / `defaultEstimateTokens` over freshly built views,
// and `JSON.stringify` of the whole list.
const handoffOracle = (rows: readonly RunMessage[]) => tokensOf(rows.map(toHandoffView), defaultEstimateTokens);
const listOracle = (list: readonly unknown[]) => defaultEstimateTokens(JSON.stringify(list));

describe('tokenMemo: a REPLACED field is read again (regression)', () => {
  const row = (): RunMessage => ({ role: 'assistant', content: 'checking', toolCalls: [{ id: 'a', name: 'read_file', arguments: '{"path":"x.ts"}' }] });
  const replacements: Array<[string, (r: RunMessage) => void]> = [
    ['parts', (r) => { r.parts = [{ type: 'thinking', thinking: 'a long thought '.repeat(60) }]; }],
    ['task', (r) => { r.task = true; }],
    ['meta', (r) => { r.meta = { provider: 'p', stop: 'end_turn' }; }],
    ['toolCallId', (r) => { r.toolCallId = 'answered-call'; }],
    ['toolCalls', (r) => { r.toolCalls = [{ id: 'b', name: 'edit_file', arguments: JSON.stringify({ path: 'y.ts', content: 'z'.repeat(400) }) }]; }],
  ];
  for (const [field, replace] of replacements) {
    it(`regression: a replaced ${field} gives the uncached count and a rebuilt packer row`, () => {
      const r = row();
      expect(transcriptTokens([r])).toBe(handoffOracle([r]));
      const packed = packRowOf(r);
      expect(packRowTokens(packed)).toBe(tokensOf([toPackRow(r)], defaultEstimateTokens));
      replace(r);
      expect(transcriptTokens([r])).toBe(handoffOracle([r]));
      const rebuilt = packRowOf(r);
      expect(rebuilt).not.toBe(packed);
      expect(rebuilt).toEqual(toPackRow(r));
      expect(packRowTokens(rebuilt)).toBe(tokensOf([toPackRow(r)], defaultEstimateTokens));
    });
  }

  it('regression: a packer row whose content or tool_calls is replaced is counted again', () => {
    const packed: Record<string, unknown> = { role: 'assistant', content: 'short', tool_calls: [{ id: 'a', type: 'function', function: { name: 'f', arguments: '{}' } }] };
    expect(packRowTokens(packed)).toBe(tokensOf([packed as never], defaultEstimateTokens));
    packed.content = 'a much longer text '.repeat(40);
    expect(packRowTokens(packed)).toBe(tokensOf([packed as never], defaultEstimateTokens));
    packed.tool_calls = [{ id: 'b', type: 'function', function: { name: 'g', arguments: JSON.stringify({ q: 'w'.repeat(300) }) } }];
    expect(packRowTokens(packed)).toBe(tokensOf([packed as never], defaultEstimateTokens));
  });

  it('regression: a counter over a view recounts a row whose custom flag or role is replaced', () => {
    const counter = runRowTokenCounter(toHandoffView);
    const r: RunMessage = { role: 'user', content: 'context', parts: [{ type: 'thinking', thinking: 'why' }] };
    expect(counter(r)).toBe(handoffOracle([r]));
    r.custom = true;
    expect(counter(r)).toBe(handoffOracle([r]));
    r.role = 'assistant';
    expect(counter(r)).toBe(handoffOracle([r]));
  });
});

describe('tokenMemo: masking and tool lists (regression)', () => {
  it('regression: observation masking across repeated turns counts what an uncached count gives', async () => {
    const rows: RunMessage[] = [{ role: 'system', content: 'You are a coding agent.' }, { role: 'user', content: 'Fix the parser', task: true }];
    const options = { maxTokens: 100_000_000, reserveOutputTokens: 0, tools, maskObservationsAfterTurns: 2 };
    let masked = 0;
    for (let turn = 0; turn < 12; turn += 1) {
      rows.push({ role: 'assistant', content: '', toolCalls: [{ id: `m${turn}`, name: 'read_file', arguments: JSON.stringify({ path: `f${turn}.ts` }) }] });
      rows.push({ role: 'tool', toolCallId: `m${turn}`, content: `line ${turn}\n`.repeat(80) });
      const folded = await foldRows(rows, options);
      expect(folded.result.beforeTokens).toBe(tokensOf(rows.map(toPackRow), defaultEstimateTokens) + listOracle(tools));
      expect(folded.result.afterTokens).toBe(tokensOf(folded.result.messages as never, defaultEstimateTokens) + listOracle(tools));
      masked = Math.max(masked, folded.result.maskedObservations ?? 0);
    }
    expect(masked).toBeGreaterThan(0);
  });

  it('regression: two tool lists that share their first schema, counted alternately, both count exactly and stay cached', () => {
    const a = [tools[0]!, ...tools.slice(1, 4)];
    const b = [tools[0]!, ...tools.slice(6, 12)];
    toolsTokensOf(a);
    toolsTokensOf(b);
    const stringify = vi.spyOn(JSON, 'stringify');
    const counts: Array<[number, number]> = [];
    for (let turn = 0; turn < 4; turn += 1) counts.push([toolsTokensOf(a), toolsTokensOf(b)]);
    expect(stringify).not.toHaveBeenCalled();
    stringify.mockRestore();
    for (const [ca, cb] of counts) {
      expect(ca).toBe(listOracle(a));
      expect(cb).toBe(listOracle(b));
    }
  });

  it('regression: jsonListChars is JSON.stringify(list).length - the sum of the elements, k - 1 commas and 2 brackets', () => {
    const lists: unknown[][] = [
      [],
      [tools[0]],
      tools,
      [...tools].reverse(),
      [{ d: 'quote " and \\ backslash and \n newline', u: 'unicode é ✓ 𝄞' }, null, 7, 'text', true, [1, [2]]],
      [undefined, () => 1, Symbol('s')],
      // eslint-disable-next-line no-sparse-arrays
      [1, , 3],
    ];
    for (const list of lists) expect(jsonListChars(list)).toBe(JSON.stringify(list).length);
    for (let k = 1; k <= tools.length; k += 1) expect(toolsTokensOf(tools.slice(0, k))).toBe(listOracle(tools.slice(0, k)));
  });
});
