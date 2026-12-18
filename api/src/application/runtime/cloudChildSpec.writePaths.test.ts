import { describe, expect, it } from 'vitest';
import { childPayload, type CloudChildSpec } from './cloudChildSpec';
import { stampRunWritePaths, taskRunWritePaths } from './cloudAgent/runWritePaths';

const PROPOSALS = '.builderforce/conversion/proposed/';
/** A child's own allowlist: its payload's, on a ticket with no scope. */
const readRunWritePaths = (payload: string) => taskRunWritePaths(payload, null);

const spec: CloudChildSpec = {
  parentExecutionId: 9, rootExecutionId: 9, depth: 1, handle: '', label: 'helper', task: 'write a proposal', owner: 'Ada',
};

describe('childPayload write scope (HOST-G015)', () => {
  it('regression: a child of a write-scoped run inherits the same allowlist', () => {
    const parent = stampRunWritePaths(JSON.stringify({ chatId: 7 }), [PROPOSALS]);
    expect(readRunWritePaths(childPayload(parent, spec))).toEqual([PROPOSALS]);
  });

  it('a child of an ordinary run stays unscoped', () => {
    expect(readRunWritePaths(childPayload(JSON.stringify({ chatId: 7 }), spec))).toBeNull();
  });
});
