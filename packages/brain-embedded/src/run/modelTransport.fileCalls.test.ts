import { expect, it } from 'vitest';
import { brainModelTransport } from './modelTransport';
import type { BrainStreamFn } from '../runStore/runTypes';

it('preserves multiline source while keeping incomplete writes and unrelated calls invalid', async () => {
  const args = '{\n"path":"a","content":"a\\\"b\r\n\tc"}';
  const partial = args.slice(0, -1);
  const stream = (async () => ({ text: '', finishReason: 'tool_calls', toolCalls: [
    { id: 'a', name: 'canvas_write_build_file', args },
    { id: 'b', name: 'canvas_edit_build_file', args: partial },
    { id: 'c', name: 'other', args },
  ] })) as unknown as BrainStreamFn;
  const transport = brainModelTransport({
    turn: { open: () => ({ handlers: {}, maxTokens: undefined, completed: () => undefined, failed: (e: unknown) => e }) },
    stream,
  });
  const result = await transport.complete({ messages: [{ role: 'user', content: 'go' }], role: 'plan' });
  const calls = result.toolCalls!;
  expect(JSON.parse(calls[0]!.arguments!)).toEqual({ path: 'a', content: 'a"b\r\n\tc' });
  expect(() => JSON.parse(calls[1]!.arguments!)).toThrow();
  expect(calls[2]!.arguments).toBe(args);
});
