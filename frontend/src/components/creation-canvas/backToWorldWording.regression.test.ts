import { expect, it } from 'vitest';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';

/* Leaving an object's own surface returns to the World: there is no board to go back to, so every way back says the same thing. */
it.each(Object.entries({ en, de, es, fr, zh }))('regression: every way out of an object says it returns to the World (%s)', (_locale, catalog) => {
  const world = catalog.creationCanvas.workspaceViews.backToWorld;
  expect([catalog.creationCanvas.surface.backToBoard, catalog.poll.backToBoard, catalog.form.exit]).toEqual([world, world, world]);
});
