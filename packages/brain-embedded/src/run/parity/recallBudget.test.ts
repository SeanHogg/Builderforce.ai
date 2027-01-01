import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RECALL_TOKEN_BUDGET } from '@builderforce/agent-run';
import { formatEvermindMemoryBlock, type EvermindRecallResult } from '@seanhogg/builderforce-memory/evermind';
import { transcriptTokens } from '@seanhogg/builderforce-memory/working';
import { getRunTrace, resetBrainRunStore, startRun } from '../../brainRunStore';
import { openingRecallBudget } from '../../runStore/runMemory';
import { persistence, result, scripted } from '../../test/brainRunHarness';
import { fitRecall } from '../../windowFit/fitRecall';
import { packForModel } from '../../windowFit/packForModel';
import { windowFitTranscript } from '../../test/windowFitTranscript';

const question = 'Which embedding index should the desktop editor use for new project searches?';
const instructions = 'Use the project evidence and cite its source. Preserve the rollback path.';
const notes = [
  'The desktop editor uses the native general embedding index, revision r4.',
  'The browser uses r4-web. Its stored vectors cannot be relabelled as native r4.',
  'Qwen code search remains on r3 and r3-web for this release.',
  'Check the new index row count and each document fingerprint before switching.',
  'Build alongside the previous index. Keep it available until the swap is verified.',
  'Cancel a pending swap if the active project changes during indexing.',
  'Exclude generated bundles from workspace indexing and retain tracked sources.',
  'Batch page reads during a rebuild and release the old cursor after the last row.',
];
const items: EvermindRecallResult['items'] = notes.map((text, i) => ({
  id: 310 + i, tier: i === 0 ? 'chat' : 'project', score: 1 - i / 12,
  text: `[migration.md#${i + 1}] ${text} Validation record from the desktop and browser migration rehearsal. Compare the manifest for the same project and document revision. Never mix vectors from another model or reuse the index across project scopes. Record ${i + 1} was checked against a clean installation and a previously indexed workspace.`,
}));
const knowledge = notes.map((text, i) => ({ text: `${text} See indexing runbook step ${i + 1}.`, source: `docs/index.md#${i + 1}` }));
const cost = (content: string) => transcriptTokens([{ role: 'system', content }]);

beforeEach(resetBrainRunStore);

describe('recall budget', () => {
  it.each(['web', 'vscode'] as const)('regression: %s injects only the selected project memories and cited knowledge', async entryPoint => {
    const { stream, asked } = scripted([() => result({ text: 'Use native r4. [migration.md#1]' })]);
    const recall = vi.fn(async () => knowledge);
    await startRun(5101, {
      entryPoint, projectId: 703, resolvedSystemPrompt: instructions, userTurn: question,
      stream, persistence, recall: { recall },
      evermind: { recall: async () => ({ seeded: true, mode: 'connected', version: 3, items }) },
    });
    expect(recall).toHaveBeenCalledWith(expect.objectContaining({ projectId: 703 }));
    const prompt = asked[0]!.messages.map(m => m.content).join('\n');
    expect(prompt).toContain(question);
    expect(prompt).toContain(instructions);
    expect(prompt).toContain('[docs/index.md#1]');
    const selected = fitRecall(items, RECALL_TOKEN_BUDGET / 2);
    expect(prompt).toContain(selected.block);
    expect(prompt).not.toContain('[migration.md#8]');
    expect(getRunTrace(5101).find(row => row.label === 'evermind.recall')?.result).toMatchObject({
      items: selected.selected, count: selected.selected.length, blockTokens: selected.blockTokens,
    });
    const full = formatEvermindMemoryBlock(items);
    const before = cost(full);
    expect(before).toBeGreaterThan(selected.blockTokens);
    console.info('Recall fixture', { entryPoint, before, after: selected.blockTokens, retained: selected.selected.length, candidates: items.length });
  });

  it('regression: a large entry cannot cut through a citation or displace the next complete fact', () => {
    const single = formatEvermindMemoryBlock([items[0]!]);
    const oversized = { ...items[1]!, text: 'archived build transcript '.repeat(800) };
    expect(fitRecall([oversized, ...items], cost(single))).toEqual({
      selected: [items[0]], block: single, blockTokens: cost(single),
    });
    expect(fitRecall(items, cost(single), single.length - 1).selected).not.toContain(items[0]);
    for (const limit of [0, -1, NaN, Infinity]) expect(fitRecall(items, limit).block).toBe('');
    expect(fitRecall([oversized], Number.MAX_SAFE_INTEGER).block).toBe('');
    expect(fitRecall(items, 1_200, NaN).block).toBe('');
    expect(fitRecall(items.slice(0, 2)).block).toBe(formatEvermindMemoryBlock(items.slice(0, 2)));
  });

  it('regression: a small model window reserves the original request, system and output first', () => {
    const { stream } = scripted([]);
    const req = {
      entryPoint: 'web' as const, model: 'local/webllm/Qwen3-1.7B-q4f16_1-MLC', maxTokens: 3_072,
      resolvedSystemPrompt: instructions, stream, persistence, recall: { recall: async () => knowledge },
    };
    const messages = [{ role: 'user' as const, content: question }];
    const available = openingRecallBudget(req, messages, instructions);
    expect(available).toBe(1_024 - cost(instructions) - cost(question));
    expect(openingRecallBudget(req, messages, instructions, [{
      type: 'function', function: { name: 'lookup', description: 'Search documents', parameters: {} },
    }])).toBeLessThan(available);
    expect(openingRecallBudget({ ...req, maxTokens: 4_096 }, messages, instructions)).toBe(0);
    expect(openingRecallBudget({ ...req, model: 'local/bfi/bonsai-8b-q1_0' }, messages, instructions)).toBe(RECALL_TOKEN_BUDGET);
  });

  it('regression: window hand-off skips an oversized memory without ever slicing its text', async () => {
    const oversized = { ...items[0]!, text: 'oversized transcript '.repeat(900) };
    const { messages } = await packForModel({
      messages: windowFitTranscript(), to: 'local/bfi/bonsai-1.7b-q1_0', contextTokens: 4_096, maxTokens: 512,
      recall: async () => ({ seeded: true, mode: 'connected', version: 3, items: [oversized, items[0]!] }),
    });
    const text = messages.map(m => m.content).join('\n');
    expect(text).not.toContain('oversized transcript');
    expect(text).toContain(items[0]!.text);
    expect(text).toContain('Now wire the chip row.');
  });
});
