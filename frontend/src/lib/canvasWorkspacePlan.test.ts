import { expect, it } from 'vitest';
import { canvasSystemMessages, type CanvasPromptInput } from './canvasAiSystemPrompt';
import { canvasModeDirective } from './canvasModeDirective';

const input: CanvasPromptInput = {
  prompt: 'Outline a plan for migrating a TypeScript parser without editing files.',
  memoryBlock: 'Remember the parser contract.',
  canvasSnapshot: 'Parser architecture diagram',
  persistence: 'local',
};

it('keeps board context, recall, guest constraints and mode on a read-only workspace plan', () => {
  const messages = canvasSystemMessages(input);
  const text = messages.map(m => m.content).join('\n');
  expect(text).toContain(input.canvasSnapshot);
  expect(text).toContain(input.memoryBlock);
  expect(text).toContain('ANONYMOUS');
  expect(text).not.toContain('canvas_add_game');
  expect(messages.at(-2)?.content).toBe(canvasModeDirective('chat', undefined));
  expect(messages.at(-1)).toEqual({ role: 'user', content: input.prompt });
});

it.each<Partial<CanvasPromptInput>>([
  { prompt: 'Plan how to launch a social campaign. No file edits.' },
  { prompt: 'Plan how to update the CLI and fix the tests without modifying files.' },
  { prompt: 'Build a game using TypeScript.' },
  { participant: { name: 'Designer', instructions: 'Check the illustration.' } },
  { mode: 'work' },
])('preserves the authoring contract for ordinary and specialist turns %o', overrides => {
  expect(canvasSystemMessages({ ...input, ...overrides }).some(row => String(row.content).includes('canvas_add_game'))).toBe(true);
});
