import { describe, expect, it } from 'vitest';
import { scopeChangesToChat } from './chatChangeScope';

describe('chatChangeScope path normalisation (shared walk helpers)', () => {
  const changes = [{ id: 'C:\\repo\\src\\a.ts', path: 'src/a.ts' }];

  it('regression: a recorded path with backslashes and a leading ./ matches the repo-relative path', () => {
    expect(scopeChangesToChat(changes, ['.\\src\\a.ts'])).toHaveLength(1);
  });

  it('regression: a different file is still not matched', () => {
    expect(scopeChangesToChat(changes, ['.\\src\\b.ts'])).toHaveLength(0);
  });
});
