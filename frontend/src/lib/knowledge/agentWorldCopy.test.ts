import { describe, expect, it } from 'vitest';
import { AGENT_WORLD_COPY_EN } from '@builderforce/knowledge-graph-view';
import en from '@/i18n/messages/en.json';
import de from '@/i18n/messages/de.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';

describe('regression: localized Agent World controls', () => {
  it('keeps the web and editor shell catalogs in step with the shared component', () => {
    expect(en.agentWorldShell).toEqual(AGENT_WORLD_COPY_EN);
    for (const catalog of [de, es, fr, zh]) {
      expect(Object.keys(catalog.agentWorldShell).sort()).toEqual(Object.keys(AGENT_WORLD_COPY_EN).sort());
      expect(catalog.agentWorldShell.answerFailed).not.toBe(AGENT_WORLD_COPY_EN.answerFailed);
      for (const [key, template] of Object.entries(AGENT_WORLD_COPY_EN)) {
        const localized = catalog.agentWorldShell[key as keyof typeof AGENT_WORLD_COPY_EN];
        expect(localized.match(/\{\w+\}/g)?.sort()).toEqual(template.match(/\{\w+\}/g)?.sort());
      }
    }
  });
});
