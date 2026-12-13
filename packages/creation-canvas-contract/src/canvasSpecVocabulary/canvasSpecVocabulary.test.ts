import { describe, expect, it } from 'vitest';
import { CANVAS_FIELD_VOCABULARY } from '../canvasObjectFieldVocabulary.js';
import { applyCanvasBoardTool } from '../canvasBoardTools.js';
import { CREATION_OBJECT_KINDS } from '../objectKinds.js';
import {
  SPEC_FAMILY_TABLES, specCommonFlags, specFlags, specKindAuthoredFields, specKindBookkeepingFields, specKindFlags, specKindMutableFields,
  specKindStoredDerivedFields,
} from './index.js';

describe('specFlags', () => {
  it('returns a field\'s name and only the flags it carries', () => {
    expect(specFlags('hiring', 'candidate', 'headline')).toEqual({ name: 'headline' });
    expect(specFlags('hiring', 'candidate', 'consentBasis')).toEqual({ name: 'consentBasis', bookkeeping: true });
    expect(specFlags('hiring', 'candidate', 'selfIdentification')).toEqual({ name: 'selfIdentification', restricted: true, bookkeeping: true });
    expect(specFlags('people', 'policy', 'reviewAt')).toEqual({ name: 'reviewAt', deadline: true });
    expect(specCommonFlags('offerRef')).toEqual({ name: 'offerRef', derived: true, bookkeeping: true });
  });

  it('throws for a field the table does not declare, so a typo fails the first import', () => {
    expect(() => specFlags('hiring', 'candidate', 'nope')).toThrow(/declares no field "nope"/);
  });
});

describe('spec kind field lists', () => {
  it('leave derived, computed and restricted fields out of what a model may author', () => {
    expect(specKindMutableFields('candidate')).toContain('headline');
    expect(specKindMutableFields('candidate')).not.toContain('selfIdentification');
    expect(specKindMutableFields('placement')).not.toContain('clientAccount');
    expect(specKindMutableFields('orgChart')).not.toContain('headcount');
    expect(specKindMutableFields('headcountPlan')?.[0]).toBe('content');
  });

  it('carry the stored derived fields of a kind', () => {
    expect(specKindStoredDerivedFields('erd')).toEqual(['ddl', 'mermaid', 'issues']);
    expect(specKindAuthoredFields('erd')).toEqual(['dataModel', 'dialect', 'notes', 'summary', 'sources', 'sourceObjectId']);
  });

  it('regression: the fallback is gone — every registered family has a table and every spec kind has mutable fields', () => {
    expect(Object.keys(SPEC_FAMILY_TABLES).sort()).toEqual([
      'academic', 'career', 'dataArchitecture', 'dataScience', 'founder', 'hiring', 'legal', 'marketing', 'model', 'operations', 'people', 'sellMotion', 'shared',
    ]);
    for (const family of Object.values(SPEC_FAMILY_TABLES)) {
      for (const kind of Object.keys(family)) expect(specKindMutableFields(kind)?.[0]).toBe('content');
    }
    // Every kind of the registry is either hand-authored or in a family table: none is left without a vocabulary entry.
    const missing = CREATION_OBJECT_KINDS.filter((kind) => !CANVAS_FIELD_VOCABULARY[kind]);
    expect(missing).toEqual([]);
    expect(specKindFlags('capTable')).toBeDefined();
  });
});

describe('bookkeeping is per kind', () => {
  it('regression: a name that is bookkeeping on one kind stays authored work on another', () => {
    // `stage` is bookkeeping on a founder `idea` and an ordinary authored field on a hiring `candidate`.
    expect(specKindBookkeepingFields('idea')).toContain('stage');
    expect(specKindBookkeepingFields('candidate')).not.toContain('stage');
    expect(CANVAS_FIELD_VOCABULARY.idea?.content).not.toContain('stage');
    expect(CANVAS_FIELD_VOCABULARY.candidate?.content).toContain('stage');
  });

  it('regression: a candidate carrying only a stage is not an empty shell, an idea carrying only a stage is', () => {
    const empty = { objects: [], connections: [] };
    const author = { ref: 'manifest:x', name: 'x' };
    const options = { newId: () => 'o1', now: () => '2026-12-13T00:00:00.000Z' };
    expect(applyCanvasBoardTool(empty, 'canvas.objects.add', { kind: 'candidate', title: 'Ada', fields: { stage: 'screen' } }, author, options)).toHaveProperty('graph');
    expect(applyCanvasBoardTool(empty, 'canvas.objects.add', { kind: 'idea', title: 'Pivot', fields: { stage: 'validated' } }, author, options)).toMatchObject({ unchanged: true, result: { code: 'rejected_by_gate' } });
  });
});

describe('the vocabulary now covers migrated spec kinds', () => {
  it('has an entry whose content fields exclude bookkeeping', () => {
    expect(CANVAS_FIELD_VOCABULARY.candidate?.mutable).toContain('headline');
    expect(CANVAS_FIELD_VOCABULARY.candidate?.content).toContain('headline');
    expect(CANVAS_FIELD_VOCABULARY.candidate?.content).not.toContain('consentBasis');
  });

  it('regression: the server reducer refuses a restricted field and an empty candidate shell', () => {
    const empty = { objects: [], connections: [] };
    const author = { ref: 'manifest:recruiter', name: 'recruiter' };
    const options = { newId: () => 'c1', now: () => '2026-12-13T00:00:00.000Z' };
    const shell = applyCanvasBoardTool(empty, 'canvas.objects.add', { kind: 'candidate', title: 'Ada', fields: { consentBasis: 'consent' } }, author, options);
    expect(shell).toMatchObject({ unchanged: true, result: { code: 'rejected_by_gate' } });
    const added = applyCanvasBoardTool(empty, 'canvas.objects.add', { kind: 'candidate', title: 'Ada', fields: { headline: 'Engineer', selfIdentification: [{ category: 'x', response: 'y' }] } }, author, options);
    expect(added).toHaveProperty('graph');
    const content = (added as { graph: { objects: { content: Record<string, unknown> }[] } }).graph.objects[0]!.content;
    expect(content.headline).toBe('Engineer');
    expect(content).not.toHaveProperty('selfIdentification');
  });
});
