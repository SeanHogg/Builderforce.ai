import { describe, expect, it } from 'vitest';
import { publicGithubHeaders } from './publicGithubHeaders';

describe('publicGithubHeaders', () => {
  it('names the caller and asks for the v3 JSON media type', () => {
    expect(publicGithubHeaders('Some-Bot/1.0')).toEqual({ Accept: 'application/vnd.github+json', 'User-Agent': 'Some-Bot/1.0' });
  });

  it('regression: the public releases read still sends the same headers it always did', () => {
    expect(publicGithubHeaders('Builderforce-Downloads')).toEqual({
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Builderforce-Downloads',
    });
  });
});
