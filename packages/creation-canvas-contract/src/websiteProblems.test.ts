import { describe, expect, it } from 'vitest';
import { authoredWebsiteProblem, websiteProblems } from './website.js';

const hero = { id: 'hero', kind: 'hero', heading: 'Hello', body: 'We help', cta: 'Start' };
const features = { id: 'f', kind: 'features', heading: 'What you get' };
const site = (...sections: unknown[]) => ({ pages: [{ name: 'Home', path: '/', sections }] });

describe('what stops a website from being a real one', () => {
  it('lists every problem, most basic first', () => {
    expect(websiteProblems(null)).toEqual(['no_fields']);
    expect(websiteProblems({})).toEqual(['no_pages']);
    expect(websiteProblems(site(features))).toEqual(['no_hero', 'hero_only']);
    expect(websiteProblems(site(hero))).toEqual(['hero_only']);
    expect(websiteProblems(site(hero, features))).toEqual([]);
  });

  it('regression: a tool is still refused with the first problem, in the same words', () => {
    expect(authoredWebsiteProblem([])).toBe('Website fields are required.');
    expect(authoredWebsiteProblem({})).toBe('Author fields.pages as WYSIWYG pages with name, path, and renderable sections.');
    expect(authoredWebsiteProblem(site(features, features))).toBe('The WYSIWYG site needs an authored hero section with heading, body, and cta.');
    expect(authoredWebsiteProblem(site(hero))).toBe('The WYSIWYG site needs at least one authored section beyond its hero.');
    expect(authoredWebsiteProblem(site(hero, features))).toBeNull();
  });
});
