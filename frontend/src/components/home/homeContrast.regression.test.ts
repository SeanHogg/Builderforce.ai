import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string): string => readFileSync(path.resolve(__dirname, file), 'utf8');
const ruleOf = (source: string, selector: string): string | undefined => source.split(`${selector} {`)[1]?.split('}')[0];

describe('home page text stays readable', () => {
  it.each([
    ['TensionBeat.module.css', '\n.faded'],
    ['MeetCarousel.tsx', '\n        .meet-evermind-old'],
  ])('regression: %s sets old text back by colour, never by opacity', (file, selector) => {
    const rule = ruleOf(read(file).replace(/\r\n/g, '\n'), selector);
    expect(rule).toContain('var(--text-muted)');
    expect(rule).not.toContain('opacity');
  });

  it('regression: the legal links in the data note are underlined, not told apart by colour alone', () => {
    const source = read('AboutAppSection.tsx');
    expect(source).toMatch(/LEGAL_LINK = \{[^}]*textDecoration: 'underline'/);
    expect(source.match(/href="\/legal\/(privacy|terms)" style=\{LEGAL_LINK\}/g)).toHaveLength(2);
  });
});
