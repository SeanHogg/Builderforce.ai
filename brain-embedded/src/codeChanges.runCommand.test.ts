import { describe, expect, it } from 'vitest';
import { codeChangesOf } from './codeChanges';

describe('codeChangesOf for run_command changedFiles', () => {
  it('regression: reported paths are trimmed, de-duplicated, and blank or non-string entries dropped', () => {
    const out = { ok: true, changedFiles: ['  src/a.ts ', 'src/a.ts', '', '   ', 42, null, 'src/b.ts'] };
    expect(codeChangesOf('run_command', { command: 'node codemod.js' }, out)).toEqual(['src/a.ts', 'src/b.ts']);
  });

  it('regression: a command whose only changed files are blank or scratch changes no code', () => {
    expect(codeChangesOf('run_command', { command: 'x' }, { ok: true, changedFiles: ['  ', 'frontend/_tmp.cjs'] })).toBeNull();
  });

  it('regression: a changedFiles value that is not an array is read as nothing', () => {
    expect(codeChangesOf('run_command', { command: 'x' }, { ok: true, changedFiles: 'src/a.ts' })).toBeNull();
  });
});
