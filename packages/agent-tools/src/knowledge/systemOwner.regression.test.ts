import { expect, it } from 'vitest';
import { systemOwner } from './systemPaths.js';

it('regression: bounded ownership skips deep suffixes without splitting folder names', () => {
    const owner = systemOwner([{ path: 'a' }, { path: 'a/b' }], 3);
    expect(owner('a/b/src/sub/file')).toBe('a/b');
    expect(owner('a/beta/src/sub/file')).toBe('a');
    expect(owner('abcde/file')).toBeUndefined();
});

it('regression: indexed ownership matches whole directory segments and the deepest nested system', () => {
    const roots = [{ path: 'a' }, { path: 'a/b' }];
    const owner = systemOwner(roots);
    expect(owner('a/b/file')).toBe('a/b');
    expect(owner('a/beta/file')).toBe('a');
    expect(owner('ab/file')).toBeUndefined();
    expect(systemOwner([...roots, { path: '' }])('other/file')).toBe('');
});
