import { expect, it } from 'vitest';
import { systemOwner } from './systemPaths.js';

it('regression: indexed ownership matches whole directory segments and the deepest nested system', () => {
    const roots = [{ path: 'a' }, { path: 'a/b' }];
    const owner = systemOwner(roots);
    expect(owner('a/b/file')).toBe('a/b');
    expect(owner('a/beta/file')).toBe('a');
    expect(owner('ab/file')).toBeUndefined();
    expect(systemOwner([...roots, { path: '' }])('other/file')).toBe('');
});
