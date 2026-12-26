/** Rovr words every failed turn in the panel's language: its own messages first, then the bundled transcript catalog. */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_CHAT_ERROR_LABELS, timelineCatalogLookup } from '@seanhogg/builderforce-brain-ui';
import { withRovrChatErrors } from './chatErrorLabels';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const json = (...parts: string[]) => JSON.parse(fs.readFileSync(path.resolve(root, ...parts), 'utf8'));
/** Chrome has no in-chat download of a named model, so it has no such button. */
const FIELDS = (Object.keys(DEFAULT_CHAT_ERROR_LABELS) as Array<keyof typeof DEFAULT_CHAT_ERROR_LABELS>).filter((field) => field !== 'downloadModel');

afterEach(() => vi.unstubAllGlobals());

it.each([['en', 'en'], ['de', 'de'], ['es', 'es'], ['fr', 'fr'], ['zh_CN', 'zh']])('regression: %s has every sentence of the error banner', (locale, web) => {
  const messages = json('_locales', locale, 'messages.json') as Record<string, { message: string }>;
  vi.stubGlobal('chrome', { i18n: { getMessage: (key: string) => messages[key]?.message ?? '' } });
  const lookup = withRovrChatErrors(timelineCatalogLookup(json('..', '..', 'frontend', 'src', 'i18n', 'messages', `${web}.json`).brain.timeline));
  for (const field of FIELDS) {
    const text = lookup(`chatError.${field}`);
    expect(text, field).toMatch(/[\s\p{Script=Han}]|^\p{Lu}/u);
    if (locale !== 'en') expect(text, field).not.toBe(DEFAULT_CHAT_ERROR_LABELS[field]);
  }
  expect(lookup('chatError.localReasonVram')).toBe(messages.lmReasonVram!.message);
});

it('every other transcript path is left to the catalog', () => {
  expect(withRovrChatErrors((path) => `catalog:${path}`)('live.starting')).toBe('catalog:live.starting');
});
