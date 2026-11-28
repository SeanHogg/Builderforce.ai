import { describe, expect, it } from 'vitest';
import { workspacePathArg } from './canvasBuildContext';

describe('workspacePathArg normalisation (shared walk helpers)', () => {
  it('regression: trims, converts backslashes, collapses doubled slashes, drops ./ and a leading /', () => {
    expect(workspacePathArg('  .\\src\\\\App.jsx ')).toBe('src/App.jsx');
    expect(workspacePathArg('/src/App.jsx')).toBe('src/App.jsx');
    expect(workspacePathArg('./././a.ts')).toBe('a.ts');
  });

  it('regression: a non-string is the empty path', () => {
    expect(workspacePathArg(42)).toBe('');
  });
});
