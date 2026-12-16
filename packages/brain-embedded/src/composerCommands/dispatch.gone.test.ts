import { describe, expect, it } from 'vitest';
import { createComposerCommandRegistry } from './registry';
import { ComposerCommandGoneError, handleComposerInput, type ComposerDispatchText } from './dispatch';

const text: ComposerDispatchText = {
  unavailable: (id, reason) => `/${id} unavailable: ${reason}`,
  invalid: (id) => `/${id} was not run:`,
  problem: (p) => `problem:${p.code}`,
  failed: (id, message) => `/${id} failed: ${message}`,
};

describe('a command whose owner left', () => {
  it('regression: is answered with the host\'s own help model, never with an English failure line', async () => {
    const registry = createComposerCommandRegistry(
      [{ id: 'kit', syntax: '/kit', args: [], example: '/kit' }],
      { describe: (id) => `about ${id}` },
    );
    const executors = { kit: async () => { throw new ComposerCommandGoneError('kit'); } };

    const outcome = await handleComposerInput('/kit', { registry, text, executors });

    expect(outcome).toMatchObject({ handled: true, reply: { kind: 'help' } });
    // No `failed` sentence (it would carry the error's English message).
    expect(JSON.stringify(outcome)).not.toContain('no longer available');
    expect(JSON.stringify(outcome)).not.toContain('failed');
  });

  it('any other throw is still worded by the host\'s `failed`', async () => {
    const registry = createComposerCommandRegistry(
      [{ id: 'kit', syntax: '/kit', args: [], example: '/kit' }],
      { describe: (id) => id },
    );
    const executors = { kit: async () => { throw new Error('boom'); } };
    const outcome = await handleComposerInput('/kit', { registry, text, executors });
    expect(outcome).toEqual({ handled: true, reply: { kind: 'text', tone: 'error', lines: ['/kit failed: boom'] } });
  });
});
