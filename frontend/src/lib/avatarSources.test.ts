import { describe, expect, it } from 'vitest';
import { API_ORIGIN } from './apiOrigin';
import { avatarSources } from './avatarSources';

describe('avatarSources', () => {
  const path = '/api/freelancers/sam-1/avatar';

  it('keeps the upload version on both profile densities', () => {
    const url = API_ORIGIN + path + '?v=42';
    expect(avatarSources(url, 64)).toEqual({ src: url + '&w=64', srcSet: url + '&w=128 2x' });
  });

  it('rounds roster sizes up to supported widths and stops at the largest variant', () => {
    expect(avatarSources(path, 20)).toEqual({ src: path + '?w=32', srcSet: path + '?w=64 2x' });
    expect(avatarSources(path, 512)).toEqual({ src: path + '?w=512' });
    expect(avatarSources(path, 640)).toEqual({ src: path });
  });

  it.each(['https://external.example' + path, path + '?signature=x', path + '?w=32', 'blob:abc', '/logo.png'])(
    'preserves unrelated, signed and already sized URLs (%s)', url => {
      expect(avatarSources(url, 64)).toEqual({ src: url });
    },
  );
});
