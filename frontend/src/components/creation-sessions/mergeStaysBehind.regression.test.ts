import { expect, it } from 'vitest';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';

it.each([
  ['en', en, 'comments'], ['de', de, 'Kommentare'], ['es', es, 'comentarios'], ['fr', fr, 'commentaires'], ['zh', zh, '评论'],
] as const)('regression: before a merge, %s says that comments on the whole session stay behind', (_language, catalog, comments) => {
  expect(catalog.agentWorldShell.sessionMergeStaysBehind).toContain(comments);
});
