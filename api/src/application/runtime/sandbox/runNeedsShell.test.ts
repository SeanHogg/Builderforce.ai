import { describe, expect, it } from 'vitest';
import { runNeedsShell, shellNeedsOf, SHELL_SIGNALS, SHELL_TOOL_NAMES } from './runNeedsShell';

describe('runNeedsShell: the matrix', () => {
  const needs: Array<[string, { title?: string; description?: string; payload?: string }, string]> = [
    ['a ticket that says to run the tests', { title: 'Add a retry to the uploader', description: 'Cover it with unit tests and make them pass.' }, 'test'],
    ['a named test runner', { title: 'Fix the flaky vitest run' }, 'test'],
    ['a failing build', { title: 'The build fails on main' }, 'build'],
    ['a package-manager build', { description: 'Run pnpm build and fix what it reports.' }, 'build'],
    ['a type check', { title: 'Typecheck errors in the api package' }, 'build'],
    ['a lint pass', { title: 'Clean up eslint warnings' }, 'lint'],
    ['an explicit shell ask', { description: 'Open a terminal and run the migration script.' }, 'shell'],
    ['dependency installation', { description: 'Install the dependencies and regenerate the lockfile.' }, 'shell'],
    ['a payload that hands the run a shell tool', { title: 'Tidy the repo', payload: JSON.stringify({ tools: ['read_file', 'bash'] }) }, 'tool'],
  ];

  it.each(needs)('%s needs a shell', (_label, run, need) => {
    expect(runNeedsShell(run)).toBe(true);
    expect(shellNeedsOf(run)).toContain(need);
  });

  const stays: Array<[string, { title?: string; description?: string; payload?: string }]> = [
    ['a copy edit', { title: 'Update the pricing page headline' }],
    ['authoring with the word build as a verb', { title: 'Build a landing page for the launch', description: 'Write the hero copy and the feature grid.' }],
    ['a document', { title: 'Draft the release notes', description: 'A spec-style write-up of what changed.' }],
    ['a ticket with no text at all', {}],
    ['a payload with only git-API tools', { title: 'Rename a label', payload: JSON.stringify({ tools: ['read_file', 'commit_file'] }) }],
    ['an unreadable payload', { title: 'Rename a label', payload: '{not json' }],
    ['words that merely contain a signal', { title: 'Contest the latest invoice', description: 'Attest to the figures.' }],
  ];

  it.each(stays)('%s stays on the runner (no shell)', (_label, run) => {
    expect(runNeedsShell(run)).toBe(false);
    expect(shellNeedsOf(run)).toEqual([]);
  });

  it('reports every reason, not just the first', () => {
    expect(shellNeedsOf({ title: 'Fix the build, then run the tests and the linter', payload: JSON.stringify({ tools: ['shell'] }) }).sort())
      .toEqual(['build', 'lint', 'test', 'tool']);
  });

  it('reads the title and the description together, and tolerates nulls', () => {
    expect(runNeedsShell({ title: null, description: 'the unit tests are red' })).toBe(true);
    expect(runNeedsShell({ title: null, description: null, payload: null })).toBe(false);
  });
});

describe('the signals are data', () => {
  it('declares one pattern per need, never a global regex (a stateful .test would flip)', () => {
    expect(SHELL_SIGNALS.map((s) => s.need).sort()).toEqual(['build', 'lint', 'shell', 'test']);
    for (const { pattern } of SHELL_SIGNALS) expect(pattern.global).toBe(false);
  });

  it('names shell tools in lower case', () => {
    for (const name of SHELL_TOOL_NAMES) expect(name).toBe(name.toLowerCase());
  });
});
