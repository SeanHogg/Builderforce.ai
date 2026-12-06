import { describe, expect, it } from 'vitest';
import { scopeArgError } from './scopeArg.js';

describe('scopeArgError', () => {
  it('accepts plain relative directories', () => {
    for (const ok of ['.', 'api/src', 'packages/code', 'a_b-c.d']) expect(scopeArgError(ok)).toBeNull();
  });
  it('refuses traversal, absolute paths and shell syntax', () => {
    for (const bad of ['../x', 'a/../b', '/etc', 'a;rm -rf', 'a b', '$(x)', '']) expect(scopeArgError(bad)).not.toBeNull();
  });
});
