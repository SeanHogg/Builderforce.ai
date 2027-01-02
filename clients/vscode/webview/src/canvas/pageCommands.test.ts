import { expect, it, vi } from 'vitest';
import { createComposerCommandRegistry, parseComposerInput, type ComposerCommandContributions } from '@seanhogg/builderforce-brain-embedded';
import { eitherHost, pageAnswers, pageRegistry } from './pageCommands';

const hostHelp = createComposerCommandRegistry(
  [{ id: 'launch', syntax: '/launch [environment]', args: [{ name: 'environment', required: false, choices: [{ value: 'dev' }], open: true }], example: '/launch' }],
  { describe: (id) => `host ${id}` },
).help();
const none: ComposerCommandContributions = { executors: {}, environments: [], unavailable: {} };
const ready: ComposerCommandContributions = { ...none, agents: [{ value: 'CMO' }], executors: { assign: vi.fn() } };
const page = (contributed: ComposerCommandContributions, help: typeof hostHelp | undefined = hostHelp) => pageRegistry(help, contributed, (id) => `page ${id}`);

it('regression: the list holds the host\'s commands and the page\'s, each in the words of whoever has it, and help covers both', () => {
  const { entries } = page(ready).help();
  expect(entries.map(({ id, description }) => [id, description])).toEqual([['help', 'host help'], ['assign', 'page assign'], ['launch', 'host launch']]);
  expect(entries[2]).toEqual(hostHelp.entries.find(({ id }) => id === 'launch'));
  expect(parseComposerInput('/help assign', page(ready))).toMatchObject({ kind: 'command', id: 'help' });
});

it('regression: a command that cannot run now keeps its reason, and says when that is for a moment only', () => {
  const assign = (contributed: ComposerCommandContributions) => page(contributed).get('assign')?.availability;
  expect(assign(ready)).toEqual({ ok: true });
  expect(assign({ ...none, agents: [], unavailable: { assign: 'loading' }, settling: ['assign'] })).toEqual({ ok: false, reason: 'loading', settling: true });
  expect(assign({ ...none, agents: [{ value: 'CMO' }], unavailable: { assign: 'a draft' } })).toEqual({ ok: false, reason: 'a draft' });
  expect(assign(none)).toBeUndefined();
});

it.each([
  ['/assign CMO', true], ['/help', true], ['/help launch', true], ['/nothing', true],
  ['/launch dev', false], ['//launch', false], ['Assign CMO', false], ['hello', false],
])('regression: %s is answered by the page: %s', (line, answers) => {
  expect(pageAnswers(line, page(ready), hostHelp)).toBe(answers);
});

it('before the host has said what it runs, only the page\'s own command is the page\'s; without one nothing is', () => {
  expect(pageAnswers('/launch', page(ready, { entries: [] }), { entries: [] })).toBe(false);
  expect(pageAnswers('/help', page(ready, undefined), undefined)).toBe(false);
  expect(pageAnswers('/assign CMO', page(ready, undefined), undefined)).toBe(true);
  expect(pageAnswers('/help', page(none), hostHelp)).toBe(false);
});

it('each line goes to one host, and the replies of both are heard until the listener leaves', async () => {
  const fake = () => {
    const listeners = new Set<(frame: never) => void>();
    return { listeners, input: vi.fn(async () => ({ handled: true as const, jobId: 'j' })), onReply: (listener: (frame: never) => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; } };
  };
  const bridge = fake(), own = fake();
  const host = eitherHost(bridge as never, own as never, (line) => line.startsWith('/assign'));
  const off = host.onReply(vi.fn());
  await host.input({ text: '/assign CMO' });
  await host.input({ text: '/launch' });
  expect(own.input).toHaveBeenCalledExactlyOnceWith({ text: '/assign CMO' });
  expect(bridge.input).toHaveBeenCalledExactlyOnceWith({ text: '/launch' });
  expect([bridge.listeners.size, own.listeners.size]).toEqual([1, 1]);
  off();
  expect([bridge.listeners.size, own.listeners.size]).toEqual([0, 0]);
});
