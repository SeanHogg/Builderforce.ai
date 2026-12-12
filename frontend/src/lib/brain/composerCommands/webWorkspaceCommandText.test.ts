import { describe, expect, it } from 'vitest';
import { enComposerTranslate as t } from './enComposerTranslate.test-util';
import { DETECTION_NOTE_CODES } from '@builderforce/composer-commands';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { detectionNoteText, webLocText, webManifestText, webScanText } from './webWorkspaceCommandText';

describe('webManifestText', () => {
  const text = webManifestText(t);

  it('words every manifest sentence from the catalog (a missing key throws)', () => {
    expect(text.manifestWritten(2, 1)).toContain('.builderforce/builderforce.json');
    expect(text.manifestInitMoveFirst('builderforce.json', '.builderforce/builderforce.json')).toContain('/manifest move');
    expect(text.manifestMoveNone('app', ['builderforce.json', 'bfwc.app.json'])).toContain('builderforce.json, bfwc.app.json');
    expect(text.manifestMoveQuestion('a', 'b', 'app')).toContain('app');
    expect(text.manifestMoved('a', 'b')).toContain('a');
    expect(text.manifestMoveExists('a', 'b')).toContain('b');
    expect(text.manifestSchemaRemoveQuestion('f', 'u', 'app')).toContain('u');
    expect(text.manifestSchemaDropNote('u')).toContain('u');
    expect(text.manifestSchemaChanged('f')).toContain('f');
    expect(text.manifestSchemaRemoved('f')).toContain('f');
    expect([text.manifestWriteQuestion, text.manifestReplaceQuestion, text.manifestDeclined, text.manifestMoveDeclined, text.manifestSchemaKept]
      .every((sentence) => sentence.length > 0)).toBe(true);
  });

  it('puts a "Notes:" heading over detection notes, and says nothing when there are none', () => {
    expect(text.noteLines([])).toEqual([]);
    const lines = text.noteLines([{ code: 'vars-unset', params: { names: ['A'] } } as never]);
    expect(lines[0]).toBe('Notes:');
    expect(lines.length).toBe(2);
  });
});

const CATALOGS = { en, zh, es, fr, de } as unknown as Record<string, { composerCommands: { notes: Record<string, string>; reasons: Record<string, string> } }>;
const placeholders = (sentence: string): string[] => [...new Set(sentence.match(/\{\w+\}/g) ?? [])].sort();

describe('detection notes', () => {
  it('regression: every note code has a sentence in ALL FIVE catalogs, with the same placeholders as English (notes are no longer English-only)', () => {
    expect(DETECTION_NOTE_CODES.length).toBeGreaterThan(30);
    for (const [locale, catalog] of Object.entries(CATALOGS)) {
      for (const code of DETECTION_NOTE_CODES) {
        const sentence = catalog.composerCommands.notes[code];
        expect(sentence, `${locale}: notes.${code}`).toBeTruthy();
        expect(placeholders(sentence!), `${locale}: notes.${code}`).toEqual(placeholders(CATALOGS.en!.composerCommands.notes[code]!));
      }
      expect(catalog.composerCommands.notes.withSource, `${locale}: notes.withSource`).toContain('{source}');
      expect(catalog.composerCommands.reasons.needsApp, `${locale}: reasons.needsApp`).toBeTruthy();
    }
  });

  it('words a note from its code and shared arguments, prefixed by the file it is about', () => {
    expect(detectionNoteText(t, { code: 'vars-unset', params: { names: ['A', 'B'] } })).toBe('Variables with no value are not written: A, B.');
    expect(detectionNoteText(t, { code: 'port-moved', params: { service: 'api', wanted: 3000, port: 3001, command: 'npm start' }, source: 'compose.yml' }))
      .toBe('compose.yml: Service "api" also wanted port 3000, so it was given 3001: tell its command (npm start).');
    expect(detectionNoteText(t, { code: 'manifest-jobs-unmapped', params: {} })).toContain('jobs have no blueprint field');
  });
});

describe('webLocText', () => {
  it('words every /loc sentence from the catalog', () => {
    const text = webLocText(t);
    expect(text.locTotals('1', '2', '3', '4')).toBe('Code: 1 lines · Tests: 2 lines · Files over 400 lines: 3 · Files measured: 4');
    expect(text.locDelta('+1', '+2%', '+3', '0')).toContain('+2%');
    expect(text.locFailed('boom')).toContain('boom');
    expect(text.locTruncated('9')).toContain('9');
    expect(text.locSkipped('2')).toContain('2');
    expect(text.locBaseline('today', 'abc')).toContain('abc');
    expect(text.locLargest).not.toBe('');
    expect(text.locByFolder).not.toBe('');
    expect(text.locDescription).toContain('Measure the code');
  });
});

describe('webScanText', () => {
  it('words every /scan sentence from the catalog', () => {
    const text = webScanText(t);
    expect(text.eslintMissing('web')).toContain('npm install');
    expect(text.eslintTimeout('web', 300)).toContain('web');
    expect(text.eslintFailed('web', 'x')).toBe('ESLint failed in web: x');
    expect(text.eslintJson('web')).toContain('web');
    expect(text.eslintCleared(3)).toContain('3');
    expect(text.eslintFindings(4, 2)).toContain('2');
    expect(text.fixAvailable('d')).toBe('Fix available · d');
    expect(text.unavailable('x')).toBe('Unavailable: x');
    expect(text.coverageBranches('c.json', 1, 2)).toBe('c.json · covered branches 1/2');
    expect([text.saveFirst, text.fixAction, text.coverageNone, text.stopped, text.busy, text.visualizerDesktop].every((sentence) => sentence.length > 0)).toBe(true);
  });
});
