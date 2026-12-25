/**
 * regression: the Brain preamble skips its own Evermind recall (and the recall hint read) for a standalone greeting, which the
 * kernel answers from the task alone (agent-run's `greetingAnswer`). Every other turn recalls exactly as before. One preamble serves
 * all four brain-embedded hosts (VSIX, canvas, browser-worker, rovr).
 */
import { describe, expect, it, vi } from 'vitest';
import { makeCell } from './runCell';
import { prepareBrainRun } from './runPreamble';
import type { BrainRunRequest } from './runTypes';

async function preambleRecalls(content: string, transcript?: { role: 'user' | 'assistant'; content: string }[]) {
  const c = makeCell();
  c.transcript = transcript ?? [{ role: 'user', content }];
  const recall = vi.fn(async () => ({ seeded: false, items: [], version: 0 }));
  const recallHint = vi.fn(async () => undefined);
  const req = {
    resolvedSystemPrompt: 'You are the editor agent.',
    tools: [],
    runTool: async () => ({ ok: true }),
    stream: async () => { throw new Error('the preamble makes no model call'); },
    chatMode: 'work',
    evermind: { recall },
    recallHint,
  } as unknown as BrainRunRequest;
  const run = await prepareBrainRun(1, c, req, 1);
  return { run, recalls: recall.mock.calls.length, hints: recallHint.mock.calls.length };
}

describe('regression: preamble recall on a greeting', () => {
  it.each(['hi', 'Hello!', 'bonjour'])('%s: 0 preamble recalls and no recall hint read', async (prompt) => {
    const { run, recalls, hints } = await preambleRecalls(prompt);
    expect(run).not.toBeNull();
    expect(recalls).toBe(0);
    expect(hints).toBe(0);
    expect(run!.recalled).toBeNull();
  });

  it('a non-greeting recalls once, as before', async () => {
    const { run, recalls, hints } = await preambleRecalls('fix the null check in the parser');
    expect(run).not.toBeNull();
    expect(recalls).toBe(1);
    expect(hints).toBe(1);
  });

  it('a greeting that is a follow-up (not a fresh conversation) still recalls', async () => {
    const { recalls } = await preambleRecalls('hi', [
      { role: 'user', content: 'fix the parser' },
      { role: 'assistant', content: 'Done.' },
      { role: 'user', content: 'hi' },
    ]);
    expect(recalls).toBe(1);
  });
});
