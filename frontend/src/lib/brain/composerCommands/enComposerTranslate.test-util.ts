/**
 * Test support: a `ComposerTranslate` over the REAL English `composerCommands` catalog. A key the code asks for that the
 * catalog does not hold throws, so a test that words a command also proves its keys exist. Placeholders are filled
 * (`{name}` and `{name, number}`); ICU plural blocks are left as written (their wording is not under test).
 */
import en from '@/i18n/messages/en.json';
import type { ComposerTranslate } from './webComposerCommandText';

type Tree = { [key: string]: string | Tree };

export const enComposerTranslate: ComposerTranslate = (key, values = {}) => {
  let node: string | Tree | undefined = (en as unknown as { composerCommands: Tree }).composerCommands;
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined;
  if (typeof node !== 'string') throw new Error(`composerCommands.${key} is not in the English catalog`);
  return node.replace(/\{(\w+)(?:, number)?\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
};
