/**
 * The compaction hook converts the folded rows back to the run's shape (`toRunRow`) only when it keeps them: a turn whose transcript
 * fits converts none, so a long run does not pay a whole-transcript conversion every turn. `toRunRow` is counted directly (it does not
 * serialize a string row, so a `JSON.stringify` spy would not see it).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunMessage, RunPorts } from '../../src/index.js';
import { createCompactionHook } from '../../src/policy/compaction/index.js';
import { policyCtx } from '../support/policyContext.js';

const conversions = vi.hoisted(() => ({ count: 0 }));

vi.mock('../../src/policy/compaction/rows.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/policy/compaction/rows.js')>();
  return {
    ...actual,
    toRunRow: (row: Parameters<typeof actual.toRunRow>[0]) => {
      conversions.count += 1;
      return actual.toRunRow(row);
    },
  };
});

function transcript(turns: number): RunMessage[] {
  const rows: RunMessage[] = [{ role: 'system', content: 'You are a coding agent.' }, { role: 'user', content: 'Fix the parser', task: true }];
  for (let i = 0; i < turns; i += 1) {
    rows.push({ role: 'assistant', content: '', toolCalls: [{ id: `c${i}`, name: 'read_file', arguments: JSON.stringify({ path: `src/f${i}.ts` }) }] });
    rows.push({ role: 'tool', toolCallId: `c${i}`, content: `export const v${i} = ${i};\n`.repeat(20) });
  }
  return rows;
}

function ctxOf(messages: RunMessage[]) {
  const ports: Partial<RunPorts> = { model: { complete: async () => ({ content: '' }), window: () => 100_000_000 } };
  return policyCtx({ messages, ports });
}

beforeEach(() => {
  conversions.count = 0;
});

describe('the compaction hook converts folded rows only when it keeps them', () => {
  it('regression: a turn whose transcript fits performs zero toRunRow conversions, at every transcript size', async () => {
    const hook = createCompactionHook({ maxTokens: 100_000_000, summarize: async () => null });
    for (const turns of [50, 500]) {
      const rows = transcript(turns);
      for (let turn = 0; turn < 3; turn += 1) {
        conversions.count = 0;
        expect(await hook.compact(ctxOf(rows))).toBeUndefined();
        expect(conversions.count).toBe(0);
      }
    }
  });

  it('a turn that compacts converts the rows it keeps, and only those', async () => {
    const hook = createCompactionHook({ maxTokens: 2_000, summarize: async () => 'THE SUMMARY' });
    const result = await hook.compact(ctxOf(transcript(200)));
    expect(result).toBeDefined();
    expect(result!.dropped).toBeGreaterThan(0);
    expect(conversions.count).toBe(result!.messages.length);
  });
});
