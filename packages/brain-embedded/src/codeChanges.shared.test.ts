import { describe, expect, it } from 'vitest';
import { changedFilesOfCall } from '@builderforce/agent-tools/run-guards';
import { codeChangesOf } from './codeChanges';

/** `codeChangesOf` takes THE shared reading (run-guards `changedFilesOfCall`): the two can never disagree about a call's files. */
describe('codeChangesOf over the shared reading', () => {
  it('regression: a command that reports the files it changed is a code change naming them', () => {
    expect(codeChangesOf('run_command', { command: 'node codemod.js' }, { ok: true, changedFiles: ['src/x.ts', 'frontend/_tmp.cjs'] })).toEqual(['src/x.ts']);
  });

  it('a command that reports nothing changes no code', () => {
    expect(codeChangesOf('run_command', { command: 'npm test' }, { ok: true })).toBeNull();
  });

  it('names exactly what the shared reading names, for a batched edit, a delegation and a delete', () => {
    const cases: Array<[string, unknown, unknown]> = [
      ['edit_file', { edits: [{ path: 'src/a.ts' }, { path: 'src/b.ts' }] }, { ok: true }],
      ['spawn_agent', { task: 't' }, { changedFiles: ['src/c.ts'] }],
      ['delete_file', { path: 'src/old.ts' }, { ok: true }],
    ];
    for (const [name, args, out] of cases) {
      expect(codeChangesOf(name, args, out)).toEqual(changedFilesOfCall(name, args, out));
    }
  });
});
