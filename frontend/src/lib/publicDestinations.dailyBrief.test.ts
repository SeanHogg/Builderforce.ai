import { describe, expect, it } from 'vitest';
import en from '../i18n/messages/en.json';
import zh from '../i18n/messages/zh.json';
import es from '../i18n/messages/es.json';
import fr from '../i18n/messages/fr.json';
import de from '../i18n/messages/de.json';
import { PUBLIC_DESTINATIONS, destTitleKey, footerColumns } from './publicDestinations';

describe('Daily AI Brief in the site navigation', () => {
  const entry = PUBLIC_DESTINATIONS.find((row) => row.id === 'dailyBrief');

  it('regression: is a Learn ▾ (read) destination pointing at /blog/brief, next to Blog', () => {
    expect(entry?.marketingHref).toBe('/blog/brief');
    expect(entry?.appHref).toBe('/blog/brief');
    expect(entry?.placement).toBe('read');
    const ids = PUBLIC_DESTINATIONS.map((row) => row.id);
    expect(ids.indexOf('dailyBrief')).toBe(ids.indexOf('blog') + 1);
  });

  it('regression: is linked from the footer Learn column', () => {
    const learn = footerColumns().find((column) => column.titleKey === 'colLearn');
    expect(learn?.links.map((row) => row.id)).toContain('dailyBrief');
  });

  it.each([['en', en], ['zh', zh], ['es', es], ['fr', fr], ['de', de]] as const)('%s has its title and tagline', (_locale, catalog) => {
    const dest = (catalog as unknown as { marketingNav: { dest: Record<string, { title?: string; tagline?: string }> } }).marketingNav.dest;
    expect(destTitleKey(entry!)).toBe('marketingNav.dest.dailyBrief.title');
    expect(dest.dailyBrief.title?.trim()).toBeTruthy();
    expect(dest.dailyBrief.tagline?.trim()).toBeTruthy();
  });
});
