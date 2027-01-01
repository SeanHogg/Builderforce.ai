import { describe, expect, it } from 'vitest';
import { derivedTitle } from './creationSessionTitle';

describe('the title of a board made from another one', () => {
  it('is made from the name somebody gave that one', () => {
    expect(derivedTitle('Roadmap', (name) => `Copy of ${name}`)).toBe('Copy of Roadmap');
  });

  it.each(['Untitled session', 'Unbenannte Sitzung', ''])('regression: a board made from an unnamed one (%j) is unnamed too, not named after the default', (source) => {
    expect(derivedTitle(source, (name) => `Copy of ${name}`)).toBe('Untitled session');
  });
});
