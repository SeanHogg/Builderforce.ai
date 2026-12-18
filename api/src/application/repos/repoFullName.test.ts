import { describe, expect, it } from 'vitest';
import { splitRepoFullName } from './repoFullName';

describe('splitRepoFullName', () => {
  it('splits at the first slash', () => {
    expect(splitRepoFullName('acme/api')).toEqual({ owner: 'acme', repo: 'api' });
    expect(splitRepoFullName('group/sub/project')).toEqual({ owner: 'group', repo: 'sub/project' });
  });

  it('is null when either side is empty or there is no slash', () => {
    for (const bad of ['', 'acme', '/api', 'acme/']) expect(splitRepoFullName(bad)).toBeNull();
  });
});
