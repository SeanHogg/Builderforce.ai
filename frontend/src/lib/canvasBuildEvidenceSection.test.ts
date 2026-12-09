import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import de from '@/i18n/messages/de.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import type { CanvasBuildEvidence } from './canvasBuildEvidence';
import {
  BUILD_EVIDENCE_LABEL_KEYS,
  ENGLISH_BUILD_EVIDENCE_LABELS,
  buildEvidenceLabelsFrom,
  canvasBuildEvidenceLines,
  fillLabel,
  type BuildEvidenceLabels,
} from './canvasBuildEvidenceSection';

const catalogs = { en, de, es, fr, zh } as unknown as Record<string, { buildEvidenceReport: Record<string, string> }>;

const evidence: CanvasBuildEvidence = {
  failures: [{
    at: Date.parse('2026-12-09T10:00:00.000Z'), workspaceId: 7, command: 'npm run build', exitCode: 1,
    output: 'boom', problems: [{ severity: 'error', source: 'build', message: 'Unexpected token' }],
  }],
  gates: [{
    at: Date.parse('2026-12-09T10:01:00.000Z'), allowed: false, gateEnabled: true, reason: 'build failed',
    checks: [{ label: 'build', status: 'fail', detail: 'exit 1' }], buildFailuresSeen: 1,
  }],
} as unknown as CanvasBuildEvidence;

describe('fillLabel', () => {
  it('fills named placeholders and leaves an unknown one visible', () => {
    expect(fillLabel('a {count} b {id}', { count: 3 })).toBe('a 3 b {id}');
  });
});

describe('build evidence labels', () => {
  it('reads every key through the caller, once', () => {
    const asked: string[] = [];
    const labels = buildEvidenceLabelsFrom((key) => { asked.push(key); return `<${key}>`; });
    expect(asked).toEqual([...BUILD_EVIDENCE_LABEL_KEYS]);
    expect(labels.title).toBe('<title>');
  });

  it('the English defaults ARE the en catalog namespace (no drift between the two)', () => {
    expect(buildEvidenceLabelsFrom((key) => catalogs.en!.buildEvidenceReport[key]!)).toEqual(ENGLISH_BUILD_EVIDENCE_LABELS);
  });

  it.each(['de', 'es', 'fr', 'zh'])('%s carries every label with the placeholders the English one has', (locale) => {
    const reference = catalogs.en!.buildEvidenceReport;
    const translated = catalogs[locale]!.buildEvidenceReport;
    expect(Object.keys(translated).sort()).toEqual(Object.keys(reference).sort());
    for (const key of BUILD_EVIDENCE_LABEL_KEYS) {
      const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
      expect(placeholders(translated[key]!)).toEqual(placeholders(reference[key]!));
    }
  });
});

describe('canvasBuildEvidenceLines', () => {
  const german = buildEvidenceLabelsFrom((key) => catalogs.de!.buildEvidenceReport[key]!);

  it('speaks English when the caller supplies no labels', () => {
    const text = canvasBuildEvidenceLines(evidence).join('\n');
    expect(text).toContain('-- Build failures & preview gate --');
    expect(text).toContain('Build failures (1, newest last):');
    expect(text).toContain('npm run build · exit 1 · workspace 7');
    expect(text).toContain('BLOCKED · gate on · build failed');
    expect(text).toContain('buildFailuresSeen: 1');
    expect(text).toContain('checks seen: build=fail (exit 1)');
  });

  // regression: the report words come from the caller's labels, not from the module
  it('regression: the report words come from the caller labels while the data stays verbatim', () => {
    const text = canvasBuildEvidenceLines(evidence, german).join('\n');
    expect(text).toContain('-- Build-Fehler & Vorschau-Gate --');
    expect(text).toContain('Build-Fehler (1, neueste zuletzt):');
    expect(text).toContain('npm run build · Exit 1 · Workspace 7');
    expect(text).toContain('BLOCKIERT · Gate an · build failed');
    expect(text).toContain('gesehene Build-Fehler: 1');
    expect(text).not.toContain('Build failures');
    expect(text).toContain('Unexpected token');
  });

  it('says so, in the caller words, when nothing was recorded', () => {
    expect(canvasBuildEvidenceLines(undefined, german)).toEqual([
      '-- Build-Fehler & Vorschau-Gate --',
      '  (keine Build-Fehler oder Vorschau-Gate-Entscheidungen aufgezeichnet)',
    ]);
  });

  it('writes an unknown exit code and command with the caller words', () => {
    const labels: BuildEvidenceLabels = { ...ENGLISH_BUILD_EVIDENCE_LABELS, exitUnknown: 'EXIT?', unknownCommand: 'CMD?' };
    const text = canvasBuildEvidenceLines({
      failures: [{ at: 0, workspaceId: 1, command: null, exitCode: null, output: '', problems: [] }],
      gates: [],
    } as unknown as CanvasBuildEvidence, labels).join('\n');
    expect(text).toContain('(CMD?) · EXIT? ·');
  });
});
