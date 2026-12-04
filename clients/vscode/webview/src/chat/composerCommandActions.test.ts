import { describe, expect, it, vi } from 'vitest';
import { parseComposerInput, type ComposerHelpModel } from '@seanhogg/builderforce-brain-embedded/composerCommands';
import type { ComposerInputResult } from '../../../src/composerCommands/reply';
import { composerCommandActions, isCommandLine, mayBeComposerCommand } from './composerCommandActions';
import type { CommandRunResult } from './composerCommandRun';

function setup(opts: { run?: CommandRunResult; ask?: ComposerInputResult | Error } = {}) {
  let box = '';
  const draft = { get: () => box, set: (text: string) => { box = text; } };
  const submit = vi.fn();
  const seed = vi.fn();
  const showFailure = vi.fn();
  const runCommand = vi.fn(async (_line: string): Promise<CommandRunResult> => opts.run ?? { kind: 'started' });
  const ask = vi.fn(async (_line: string): Promise<ComposerInputResult> => {
    if (opts.ask instanceof Error) throw opts.ask;
    return opts.ask ?? { handled: false };
  });
  const actions = composerCommandActions({ draft, submit, seed, runCommand, ask, showFailure });
  return { actions, draft, submit, seed, showFailure, runCommand, ask, box: () => box };
}

const help = {
  entries: [
    { id: 'launch', runnable: true, insertText: '/launch ' },
    { id: 'manifest', runnable: false, insertText: '/manifest ' },
  ],
} as unknown as ComposerHelpModel;

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('isCommandLine / mayBeComposerCommand', () => {
  it('follows the parser grammar: /name then a space or the end', () => {
    expect(isCommandLine('/launch')).toBe(true);
    expect(isCommandLine('  /launch external')).toBe(true);
    expect(isCommandLine('/api/users returns 500')).toBe(false);
    expect(isCommandLine('//help me')).toBe(false);
    expect(mayBeComposerCommand('//help me')).toBe(true);
    expect(mayBeComposerCommand('make it blue')).toBe(false);
  });
});

describe('composerCommandActions', () => {
  it('sends an ordinary line through the turn door and touches no command path', () => {
    const { actions, draft, submit, runCommand, ask } = setup();
    draft.set('make the button blue');
    actions.submitLine();
    expect(submit).toHaveBeenCalledOnce();
    expect(runCommand).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });

  it('records and runs a typed command, clearing the box, and does not send it to the turn door', async () => {
    const { actions, draft, submit, runCommand, box } = setup();
    draft.set('/launch');
    actions.submitLine();
    expect(box()).toBe('');
    expect(runCommand).toHaveBeenCalledExactlyOnceWith('/launch');
    await settled();
    expect(submit).not.toHaveBeenCalled();
  });

  it('regression: an Actions-menu entry runs through the same path, so it also produces a transcript entry', async () => {
    const { actions, runCommand, seed } = setup();
    actions.choose(help, 'launch');
    expect(runCommand).toHaveBeenCalledExactlyOnceWith('/launch');
    actions.choose(help, 'manifest'); // needs arguments: put in the box, not run
    expect(seed).toHaveBeenCalledExactlyOnceWith('/manifest ');
    expect(runCommand).toHaveBeenCalledOnce();
  });

  it('regression: a reply\'s follow-up button runs through the same path', () => {
    const { actions, runCommand } = setup();
    actions.run('/launch external');
    expect(runCommand).toHaveBeenCalledExactlyOnceWith('/launch external');
  });

  it('gives the line back and shows why when the host refused it', async () => {
    const { actions, draft, box, showFailure } = setup({ run: { kind: 'refused', error: 'no host' } });
    draft.set('/launch');
    actions.submitLine();
    await settled();
    expect(box()).toBe('/launch');
    expect(showFailure).toHaveBeenCalledWith({ kind: 'text', tone: 'error', lines: ['no host'] });
  });

  it('regression: a host that calls a recorded line "not a command" leaves ONE message — the line goes back to the box, never also to the turn door', async () => {
    const { actions, draft, box, submit } = setup({ run: { kind: 'notCommand', text: '/api/users' } });
    draft.set('/launch');
    actions.submitLine();
    await settled();
    expect(submit).not.toHaveBeenCalled();
    expect(box()).toBe('/api/users');
  });

  it('regression: the panel decides "command" with the parser\'s own grammar, so a line it records is never one the host calls a message', () => {
    const registry = { get: () => undefined };
    for (const line of ['/launch', '/help', '/launch external', '/deploy prod', '  /manifest init', '/api/users returns 500', '//help me', 'make it blue', '/', '/Launch', '/a/b']) {
      const parsed = parseComposerInput(line, registry).kind;
      expect(isCommandLine(line), line).toBe(parsed !== 'message' && parsed !== 'escaped');
    }
  });

  it('gives the line back and shows why when the chat could not record it', async () => {
    const { actions, draft, box, showFailure } = setup({ run: { kind: 'unrecorded', error: 'journal locked' } });
    draft.set('/launch');
    actions.submitLine();
    await settled();
    expect(box()).toBe('/launch');
    expect(showFailure).toHaveBeenCalledWith({ kind: 'text', tone: 'error', lines: ['journal locked'] });
  });

  it('a started run needs nothing more from the box or the notices: the host owns it', async () => {
    const { actions, showFailure, submit } = setup();
    actions.run('/launch');
    await settled();
    expect(showFailure).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it('sends an escaped // line through the turn door with its one slash removed, never recording it', async () => {
    const { actions, draft, submit, runCommand, box } = setup({ ask: { handled: false, text: '/help me' } });
    draft.set('//help me');
    actions.submitLine();
    await settled();
    expect(runCommand).not.toHaveBeenCalled();
    expect(box()).toBe('/help me');
    expect(submit).toHaveBeenCalledOnce();
  });

  it('puts an escaped line back in the box and shows why when the host refused it', async () => {
    const { actions, draft, submit, box, showFailure } = setup({ ask: new Error('no host') });
    draft.set('//help me');
    actions.submitLine();
    await settled();
    expect(box()).toBe('//help me');
    expect(submit).not.toHaveBeenCalled();
    expect(showFailure).toHaveBeenCalledWith({ kind: 'text', tone: 'error', lines: ['no host'] });
  });

  it('answers Alt+Enter on a command now and queues anything else', async () => {
    const { actions, draft, runCommand } = setup();
    const queued = vi.fn();
    draft.set('/help');
    actions.queueOr(queued)();
    expect(runCommand).toHaveBeenCalledOnce();
    expect(queued).not.toHaveBeenCalled();
    draft.set('later');
    actions.queueOr(queued)();
    expect(queued).toHaveBeenCalledOnce();
  });
});
