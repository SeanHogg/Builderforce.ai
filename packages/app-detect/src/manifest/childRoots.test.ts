import { describe, expect, it } from 'vitest';
import { readChildRoots } from './childRoots';

describe('readChildRoots', () => {
  it('returns nothing when the manifest declares no children', () => {
    expect(readChildRoots({ version: 1 })).toEqual({});
  });

  it('accepts disjoint canonical project-relative roots', () => {
    const children = { web: 'apps/web', api: 'apps/api', docs: 'docs' };
    expect(readChildRoots({ children })).toEqual({ roots: children });
  });

  it.each([null, [], 'apps/web', 3])('rejects a non-object children value (%j)', (children) => {
    expect(readChildRoots({ children })).toEqual({ issue: 'children' });
  });

  it.each([
    ['Web', 'apps/web'],
    ['1web', 'apps/web'],
    ['web', '../outside'],
    ['web', '/abs/path'],
    ['web', 'apps/../secrets'],
    ['web', './apps/web'],
    ['web', 'apps/web/'],
    ['web', 'apps//web'],
    ['web', 'C:\apps'],
    ['web', ''],
  ])('rejects an invalid id or a root that escapes or is not canonical (%s: %s)', (id, root) => {
    expect(readChildRoots({ children: { [id]: root } })).toEqual({ issue: `children.${id} (invalid id or root)` });
  });

  it('rejects a non-string root', () => {
    expect(readChildRoots({ children: { web: 7 } })).toEqual({ issue: 'children.web (invalid id or root)' });
  });

  it.each([
    [{ web: 'apps', api: 'apps/api' }, 'children.api (overlapping roots)'],
    [{ api: 'apps/api', web: 'apps' }, 'children.web (overlapping roots)'],
    [{ web: 'apps/web', copy: 'apps/web' }, 'children.copy (overlapping roots)'],
  ])('rejects nested or duplicate roots (%j)', (children, issue) => {
    expect(readChildRoots({ children })).toEqual({ issue });
  });

  it('does not treat a shared name prefix as overlap', () => {
    const children = { web: 'apps/web', webhooks: 'apps/webhooks' };
    expect(readChildRoots({ children })).toEqual({ roots: children });
  });
});
