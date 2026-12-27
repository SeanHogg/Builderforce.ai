import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTranslator } from 'next-intl';
import { expect, it } from 'vitest';
import { classifyComposerLine, parseComposerInput, composerCommandName } from '@seanhogg/builderforce-brain-embedded/composerCommands';
import { buildWebComposerRegistry } from './useWebComposerRegistry';
import { webComposerCommandText, type ComposerTranslate } from './webComposerCommandText';

it.each(['en', 'de', 'fr', 'es', 'zh'])('exposes a localized /improve action and sends scoped requests to the agent in %s', locale => {
  const messages = JSON.parse(readFileSync(resolve(__dirname, '../../../i18n/messages', locale + '.json'), 'utf8'));
  const translate = createTranslator({ locale, messages, namespace: 'composerCommands' });
  const text = webComposerCommandText(translate as ComposerTranslate);
  const registry = buildWebComposerRegistry({
    registered: {}, environments: [], text,
    reasons: { starterKit: '', needsApp: '', desktop: '' },
    choices: { manifestMove: '', launchStop: '', launchExternal: '' },
  });
  const action = registry.help('improve').entries[0]!;
  expect(action).toMatchObject({ id: 'improve', runnable: false, insertText: '/improve ', availability: { ok: true } });
  expect(action.description).toEqual(messages.composerCommands.describe.improve);
  expect(action.description.length).toBeGreaterThan(10);
  expect(parseComposerInput('/improve', registry).kind).toBe('invalid');
  const scoped = '/improve search load time and memory';
  expect(composerCommandName(scoped)).toBeUndefined();
  expect(parseComposerInput(scoped, registry)).toMatchObject({ kind: 'command', args: { scope: 'search load time and memory' } });
  expect(classifyComposerLine(scoped, registry)).toEqual({ handled: false });
  expect(parseComposerInput('/improove foo', registry).kind).toBe('unknown');
});
