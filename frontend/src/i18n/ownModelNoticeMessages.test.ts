import { describe, expect, it } from 'vitest';
import de from './messages/de.json';
import en from './messages/en.json';
import es from './messages/es.json';
import fr from './messages/fr.json';
import zh from './messages/zh.json';

/**
 * The Own Model copy that used to be hard-coded English on the board and in the Brain: the
 * evaluation card's status and verdict, the adapter card's status (`creationCanvas`), and the
 * failed "Download {model}" notice (`brain`). Every locale carries each one, translated.
 */
const CATALOGS = { en, zh, es, fr, de } as Record<string, unknown>;

const KEYS = [
  'creationCanvas.evalStatusEvaluated',
  'creationCanvas.evalVerdictPassed',
  'creationCanvas.evalVerdictReview',
  'creationCanvas.evalVerdictFailed',
  'creationCanvas.statusAdapterTrained',
  'creationCanvas.statusLocalAdapterTrained',
  'creationCanvas.statusPublished',
  'creationCanvas.noticeLocalAdapterStudioOpened',
  'brain.downloadModelFailed',
];

function lookup(catalog: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), catalog);
}

describe('Own Model board and Brain notices', () => {
  it.each(Object.keys(CATALOGS))('regression: every key has copy in %s', (locale) => {
    for (const key of KEYS) expect(typeof lookup(CATALOGS[locale], key), `${locale}:${key}`).toBe('string');
  });

  it.each(['zh', 'es', 'fr', 'de'])('regression: %s translates the verdicts and the failed-download notice (no English left)', (locale) => {
    for (const key of KEYS) expect(lookup(CATALOGS[locale], key), `${locale}:${key}`).not.toBe(lookup(en, key));
  });

  it('the failed-download notice names the model', () => {
    for (const locale of Object.keys(CATALOGS)) expect(lookup(CATALOGS[locale], 'brain.downloadModelFailed')).toContain('{model}');
  });
});
