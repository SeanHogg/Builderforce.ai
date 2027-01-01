import { describe, expect, it, vi } from 'vitest';
import { composerCommandActions } from './actions';
import { createComposerCommandRegistry, heldCommand, parseComposerInput, spokenCommandLine, type ComposerCommand } from './index';
import type { CommandRunResult } from './runLine';

const ASSIGN: ComposerCommand = {
  id: 'assign',
  syntax: '/assign <agent>',
  args: [{ name: 'agent', required: true, rest: true, choices: [{ value: 'CMO' }, { value: 'Pricing analyst' }] }],
  example: '/assign CMO',
  spoken: true,
};
const registry = createComposerCommandRegistry([ASSIGN], { describe: (id) => id });
const help = registry.help();

describe('a command said as a sentence', () => {
  it('regression: "Assign CMO" stands for /assign CMO, whatever the capitals', () => {
    expect(spokenCommandLine('Assign CMO', help)).toBe('/assign CMO');
    expect(spokenCommandLine(' assign pricing analyst ', help)).toBe('/assign Pricing analyst');
  });

  it('any other sentence stays a message, however it begins', () => {
    for (const text of ['Assign', 'Assign the work to the CMO', 'Assign CMO and CFO', 'Please assign CMO', 'help CMO']) {
      expect(spokenCommandLine(text, help), text).toBeUndefined();
    }
  });

  const withAgents = (choices: { value: string; hidden?: boolean }[], reason?: string, settling?: true) => createComposerCommandRegistry([{
    ...ASSIGN, args: [{ ...ASSIGN.args[0]!, choices }], ...(reason === undefined ? {} : { availability: { ok: false as const, reason, ...(settling ? { settling } : {}) } }),
  }], { describe: (id) => id });

  it('regression: a name with quotes, dashes or double spaces is the name as it is', () => {
    const quoted = withAgents([{ value: 'Ada "Ace" Lee' }, { value: "Mia's helper" }, { value: '--bot' }, { value: 'Ada (Reach)' }]);
    for (const name of ['Ada "Ace" Lee', "Mia's helper", '--bot', 'Ada (Reach)']) {
      const line = spokenCommandLine(`Assign ${name.replace(' ', '  ')}`, quoted.help());
      expect(line).toBe(`/assign ${name}`);
      expect(parseComposerInput(line!, quoted)).toMatchObject({ kind: 'command', args: { agent: name } });
    }
    expect(parseComposerInput('/assign "Ada (Reach)"', quoted)).toMatchObject({ kind: 'command', args: { agent: 'Ada (Reach)' } });
  });

  it('regression: a name that is not one agent is understood, and never offered', () => {
    const shared = withAgents([{ value: 'Ada (Idea)' }, { value: 'Ada (Reach)' }, { value: 'Ada', hidden: true }]);
    expect(parseComposerInput(spokenCommandLine('assign ada', shared.help())!, shared)).toMatchObject({ kind: 'command', args: { agent: 'Ada' } });
    expect(parseComposerInput('/assign Bo', shared)).toMatchObject({ kind: 'invalid', problems: [{ code: 'bad-choice', choices: ['Ada (Idea)', 'Ada (Reach)'] }] });
  });

  const LINES = ['Assign CMO', 'Assign tasks to Bob', 'Assign Ada Lee of the Pricing Team (Reach)', 'Assign Sam Poe Jr.'];

  it('regression: while the agents are being read, an "Assign …" line waits, whatever its length, and is no command yet', () => {
    const loading = withAgents([], 'still loading', true).help();
    for (const text of [...LINES, '/assign CMO']) expect(heldCommand(text, loading), text).toEqual({ id: 'assign', reason: 'still loading' });
    for (const text of LINES) expect(spokenCommandLine(text, loading), text).toBeUndefined();
    for (const text of ['Assign', 'Please assign CMO', 'Assign CMO\nand CFO', '/help', '//assign CMO']) expect(heldCommand(text, loading), text).toBeUndefined();
  });

  it('regression: once they are known only a real name is the command; where they could not be read the line is answered with the reason', () => {
    const known = withAgents([{ value: 'Sam Poe Jr.' }]).help();
    expect(LINES.map((text) => heldCommand(text, known) ?? spokenCommandLine(text, known))).toEqual([undefined, undefined, undefined, '/assign Sam Poe Jr.']);
    const failed = withAgents([], 'not loaded');
    for (const text of LINES) {
      expect(heldCommand(text, failed.help()), text).toBeUndefined();
      expect(parseComposerInput(spokenCommandLine(text, failed.help())!, failed), text).toEqual({ kind: 'unavailable', id: 'assign', reason: 'not loaded' });
    }
    // Known to be nobody: there is nothing to wait for.
    expect(spokenCommandLine('Assign CMO', withAgents([]).help())).toBeUndefined();
  });

  it('an argument may be several words', () => {
    expect(parseComposerInput('/assign Pricing analyst', registry)).toMatchObject({ kind: 'command', id: 'assign', args: { agent: 'Pricing analyst' } });
  });

  it('regression: it is recorded and run as the command, and never sent to the model', () => {
    let box = 'Assign CMO';
    const submit = vi.fn();
    const runCommand = vi.fn(async (_line: string): Promise<CommandRunResult> => ({ kind: 'started' }));
    const actions = composerCommandActions({
      draft: { get: () => box, set: (text: string) => { box = text; } }, submit, seed: vi.fn(), runCommand,
      ask: async () => ({ handled: false }), showFailure: vi.fn(), spoken: (line) => spokenCommandLine(line, help),
    });
    actions.submitLine();
    expect(runCommand).toHaveBeenCalledExactlyOnceWith('/assign CMO');
    expect(submit).not.toHaveBeenCalled();
    expect(box).toBe('');
  });
});
