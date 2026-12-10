import { describe, expect, it, vi } from 'vitest';
import { createComposerCommandRegistry } from './registry';
import {
  actionExecutor,
  classifyComposerLine,
  handleComposerInput,
  type ComposerCommandExecutor,
  type ComposerDispatchText,
} from './dispatch';
import type { ComposerReply } from './reply';

const text: ComposerDispatchText = {
  unavailable: (id, reason) => `/${id} unavailable: ${reason}`,
  invalid: (id) => `/${id} was not run:`,
  problem: (p) => `problem:${p.code}`,
  failed: (id, message) => `/${id} failed: ${message}`,
};
const done: ComposerReply = { kind: 'text', tone: 'info', lines: ['done'] };

function setup(available = true) {
  const registry = createComposerCommandRegistry(
    [
      { id: 'ping', syntax: '/ping', args: [], example: '/ping', availability: available ? { ok: true } : { ok: false, reason: 'no folder' } },
      { id: 'kit', syntax: '/kit <name>', args: [{ name: 'name', required: true }], example: '/kit a' },
    ],
    { describe: (id) => id },
  );
  const executors = { ping: vi.fn<ComposerCommandExecutor>(async () => done), kit: vi.fn<ComposerCommandExecutor>(async () => done) };
  return { deps: { registry, text, executors }, executors };
}

describe('classifyComposerLine (shared dispatch)', () => {
  it('splits message, escape and command without running anything', () => {
    const { deps, executors } = setup();
    expect(classifyComposerLine('hello', deps.registry)).toEqual({ handled: false });
    expect(classifyComposerLine('//help me', deps.registry)).toEqual({ handled: false, text: '/help me' });
    expect(classifyComposerLine('/ping', deps.registry)).toMatchObject({ handled: true, input: { kind: 'command', id: 'ping' } });
    expect(executors.ping).not.toHaveBeenCalled();
  });
});

describe('handleComposerInput (shared dispatch)', () => {
  it('runs a parsed command with its canonical arguments', async () => {
    const { deps, executors } = setup();
    expect(await handleComposerInput('/kit abc', deps)).toEqual({ handled: true, reply: done });
    expect(executors.kit).toHaveBeenCalledWith({ name: 'abc' });
  });

  it('words a missing argument with the host text and that command help', async () => {
    const { deps } = setup();
    const result = await handleComposerInput('/kit', deps);
    expect(result).toMatchObject({ handled: true, reply: { kind: 'help', lines: ['/kit was not run:', 'problem:missing-arg'] } });
  });

  it('answers an unavailable command with its reason', async () => {
    const { deps, executors } = setup(false);
    const result = await handleComposerInput('/ping', deps);
    expect(result).toEqual({ handled: true, reply: { kind: 'text', tone: 'error', refusal: 'unavailable', lines: ['/ping unavailable: no folder'] } });
    expect(executors.ping).not.toHaveBeenCalled();
  });

  it('reports an executor failure in the reply', async () => {
    const { deps, executors } = setup();
    executors.ping.mockRejectedValueOnce(new Error('port in use'));
    expect(await handleComposerInput('/ping', deps)).toEqual({
      handled: true,
      reply: { kind: 'text', tone: 'error', lines: ['/ping failed: port in use'] },
    });
  });

  it('regression: a host-specific mapError words a throw it knows, and anything it returns undefined for stays generic', async () => {
    const { deps, executors } = setup();
    const mapError = (error: unknown): ComposerReply | undefined =>
      error instanceof RangeError ? { kind: 'text', tone: 'error', lines: ['mapped'] } : undefined;
    executors.ping.mockRejectedValueOnce(new RangeError('x'));
    expect(await handleComposerInput('/ping', { ...deps, mapError })).toEqual({
      handled: true,
      reply: { kind: 'text', tone: 'error', lines: ['mapped'] },
    });
    executors.ping.mockRejectedValueOnce(new Error('plain'));
    expect(await handleComposerInput('/ping', { ...deps, mapError })).toEqual({
      handled: true,
      reply: { kind: 'text', tone: 'error', lines: ['/ping failed: plain'] },
    });
  });
});

describe('actionExecutor', () => {
  it('runs the executor of the action argument and throws on an unwired one', async () => {
    const run = vi.fn<ComposerCommandExecutor>(async () => done);
    const executor = actionExecutor({ init: run });
    expect(await executor({ action: 'init' })).toBe(done);
    await expect(executor({ action: 'nope' })).rejects.toThrow('no executor for the "nope" action');
  });
});
