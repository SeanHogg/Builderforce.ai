import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineRegistry } from '@builderforce/prefetch';
import { getRunTrace, resetBrainRunStore, startRun } from '../brainRunStore';
import { persistence, result, scripted } from '../test/brainRunHarness';
import { seededRecall } from '../test/windowFitTranscript';
import { PREFLIGHT_PROBE_MS } from './deadline';
import { answerDeterministically } from './prefetchGate';
import type { BrainRunRequest } from './runTypes';

vi.mock('./prefetchGate', () => ({ answerDeterministically: vi.fn() }));

const question = 'What is the purpose of the route registrar?';
const key = 5162;
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const hit = { source: 'qa-cache' as const, text: 'It registers the route.' };
const start = (over: Partial<BrainRunRequest>) => startRun(key, {
  entryPoint: 'vscode', resolvedSystemPrompt: 'sys', userTurn: question, persistence,
  prefetch: { registry: defineRegistry([]), executors: {}, ports: { surface: 'vscode' } },
  tools: [{ type: 'function', function: { name: 'read_file', description: 'read', parameters: {} } }],
  runTool: async () => ({}),
  stream: scripted([() => result({ text: 'Done.' })]).stream,
  ...over,
});

beforeEach(() => {
  resetBrainRunStore();
  vi.useFakeTimers();
  vi.mocked(answerDeterministically).mockResolvedValue({ answered: false, tail: [] });
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe('overlapped preflight', () => {
  it('regression: a winning gate never waits for a hanging probe or records a memory hit', async () => {
    vi.mocked(answerDeterministically).mockImplementation(async () => {
      await delay(100);
      return { answered: true, tail: [] };
    });
    const answer = vi.fn(() => new Promise<null>(() => undefined));
    const stream = vi.fn();
    const run = start({ evermind: { answer, recall: async () => null }, stream });
    await vi.advanceTimersByTimeAsync(0);
    expect(answer).toHaveBeenCalledWith(question, expect.objectContaining({ probe: true, toolsAvailable: true }));
    await vi.advanceTimersByTimeAsync(100);
    await run;
    expect(answer).toHaveBeenCalledOnce();
    expect(stream).not.toHaveBeenCalled();
    expect(getRunTrace(key).filter(row => row.label === 'run.preflight')).toMatchObject([{ args: { memoryAnswer: false } }]);
    await vi.advanceTimersByTimeAsync(PREFLIGHT_PROBE_MS);
  });

  it('confirms a cache hit only after a gate miss and does not call the model', async () => {
    const answer = vi.fn(async () => hit);
    const stream = vi.fn();
    await start({ evermind: { answer, recall: async () => null }, stream });
    expect(answer).toHaveBeenCalledTimes(2);
    expect(answer).toHaveBeenNthCalledWith(1, question, expect.objectContaining({ probe: true }));
    expect(answer).toHaveBeenNthCalledWith(2, question, { toolsAvailable: true, model: undefined });
    expect(stream).not.toHaveBeenCalled();
  });

  it('regression: recall starts with the bare query and uses a timely hint before the context finishes', async () => {
    const recall = vi.fn(async () => null);
    const answer = vi.fn(async () => null);
    const run = start({
      evermind: { recall, answer },
      recallHint: async () => { await delay(100); return ' routes.ts '; },
      turnContext: async () => { await delay(300); return 'context'; },
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(recall).toHaveBeenCalledWith(question);
    await vi.advanceTimersByTimeAsync(100);
    expect(recall).toHaveBeenNthCalledWith(2, question + '\n\nroutes.ts');
    await vi.advanceTimersByTimeAsync(200);
    await run;
    expect(answer).toHaveBeenCalledOnce();
    expect(recall).toHaveBeenCalledTimes(2);
    expect(getRunTrace(key).filter(row => row.label === 'run.preflight')).toHaveLength(1);
  });

  it('regression: a 150 ms cache miss overlaps the 200 ms gate', async () => {
    vi.mocked(answerDeterministically).mockImplementation(async () => {
      await delay(200);
      return { answered: false, tail: [] };
    });
    const began = Date.now();
    let opened: number | undefined;
    const run = start({
      evermind: { recall: async () => null, answer: async () => { await delay(150); return null; } },
      stream: async () => { opened = Date.now(); return result({ text: 'Done.' }); },
    });
    await vi.advanceTimersByTimeAsync(400);
    await run;
    expect(opened! - began).toBe(200);
  });

  it('never starts speculative generation for a tool-free run', async () => {
    vi.mocked(answerDeterministically).mockResolvedValue({ answered: true, tail: [] });
    const answer = vi.fn(async () => hit);
    await start({ tools: [], runTool: undefined, evermind: { answer, recall: async () => null } });
    expect(answer).not.toHaveBeenCalled();
  });

  it('keeps the bare result when widened recall fails, with a single recall trace', async () => {
    const recall = vi.fn(async (query: string) => {
      if (query !== question) throw new Error('offline');
      return seededRecall('The route is registered in routes.ts');
    });
    await start({ evermind: { recall }, recallHint: async () => 'routes.ts' });
    expect(getRunTrace(key).filter(row => row.label === 'evermind.recall')).toMatchObject([{ args: { query: question } }]);
  });

  it('does not start another recall when the hint misses the shared deadline', async () => {
    const recall = vi.fn(async () => null);
    const run = start({
      evermind: { recall },
      recallHint: async () => { await delay(PREFLIGHT_PROBE_MS + 50); return 'late'; },
    });
    await vi.advanceTimersByTimeAsync(PREFLIGHT_PROBE_MS + 100);
    await run;
    expect(recall).toHaveBeenCalledOnce();
  });
});
