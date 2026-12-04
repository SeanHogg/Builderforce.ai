import { describe, expect, it } from 'vitest';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { CANVAS_PROMPT_PLACEMENTS, PROMPT_PLACEMENT_OPTIONS } from './canvasPromptPlacement';

const resolve = (catalog: unknown, key: string) => key.split('.')
  .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalog);

describe('prompt placement options', () => {
  it('offers every placement once', () => {
    expect(PROMPT_PLACEMENT_OPTIONS.map((option) => option.id).sort()).toEqual([...CANVAS_PROMPT_PLACEMENTS].sort());
  });

  it.each(Object.entries({ en, de, es, fr, zh }))('resolves every labelKey in %s', (_locale, catalog) => {
    for (const { labelKey } of PROMPT_PLACEMENT_OPTIONS) {
      expect(resolve(catalog, `creationCanvas.${labelKey}`), labelKey).toEqual(expect.any(String));
    }
  });
});
