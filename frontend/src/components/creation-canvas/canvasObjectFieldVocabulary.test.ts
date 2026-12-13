import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CANVAS_FIELD_VOCABULARY, CREATION_OBJECT_KINDS, SPEC_FAMILY_TABLES, specKindFlags, type SpecFamilyId } from '@builderforce/creation-canvas-contract';
import { DATA_ARCHITECTURE_SPECS } from '@/lib/dataArchitectureObjects';
import { specObjectSets } from '@/lib/specObjects';
import { creationObjectContentFields, creationObjectMutableFields } from './creationObjectRegistry';

/** The frontend files that declare each family's fields. Every family has a contract table; none keeps its own flags. */
const FAMILY_SOURCES: Record<SpecFamilyId, string | string[]> = {
  founder: ['../../lib/founderObjects.ts', '../../lib/founderMeasureSpecs.ts', '../../lib/founderMoneyFields.ts'],
  academic: '../../lib/academicObjects.ts',
  hiring: '../../lib/hiringObjects.ts',
  career: '../../lib/careerObjects.ts',
  people: '../../lib/peopleObjects.ts',
  shared: '../../lib/sharedCanvasObjects.ts',
  dataScience: '../../lib/dataScienceObjects.ts',
  operations: '../../lib/operationsObjects.ts',
  legal: '../../lib/legalObjects.ts',
  sellMotion: '../../lib/sellMotionObjects.ts',
  model: '../../lib/modelObjects.ts',
  marketing: '../../lib/marketingObjects.ts',
  dataArchitecture: '../../lib/dataArchitectureObjects.ts',
};

const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the contract-owned field vocabulary', () => {
  it('has an entry for EVERY registry kind, with no exemption', () => {
    expect(CREATION_OBJECT_KINDS.filter((kind) => !CANVAS_FIELD_VOCABULARY[kind])).toEqual([]);
  });

  it('is what the registry reads: the same mutable and content lists for every kind', () => {
    for (const kind of CREATION_OBJECT_KINDS) {
      const owned = CANVAS_FIELD_VOCABULARY[kind]!;
      expect([...creationObjectMutableFields(kind)]).toEqual([...owned.mutable]);
      expect([...creationObjectContentFields(kind)]).toEqual([...owned.content]);
    }
  });

  it('has a contract table for every spec set the frontend registers', () => {
    for (const set of specObjectSets()) expect(Object.keys(SPEC_FAMILY_TABLES)).toContain(set.id);
  });

  it('regression: every spec kind declares the contract table\'s fields in its order, and a field is computed exactly when it has a derive closure', () => {
    for (const set of specObjectSets()) {
      for (const spec of set.specs) {
        const table = specKindFlags(spec.kind);
        expect(table, `${spec.kind} has no contract table`).toBeDefined();
        expect(spec.fields.map((field) => field.name), `${spec.kind} field order`).toEqual(Object.keys(table!));
        for (const field of spec.fields) {
          expect(!!table![field.name]!.computed, `${spec.kind}.${field.name} computed`).toBe(typeof field.derive === 'function');
        }
      }
    }
  });

  it('regression: the six data-architecture kinds match the contract table in both directions too', () => {
    expect(DATA_ARCHITECTURE_SPECS).toHaveLength(6);
    for (const spec of DATA_ARCHITECTURE_SPECS) {
      const table = specKindFlags(spec.kind);
      expect(table, `${spec.kind} has no contract table`).toBeDefined();
      // Authored fields first, then the generator-written ones: the module's own order, and the table's.
      expect([...spec.mutable, ...(spec.derived ?? [])], `${spec.kind} field order`).toEqual(Object.keys(table!));
      for (const name of spec.mutable) expect(table![name]!.derived ?? false, `${spec.kind}.${name}`).toBe(false);
      for (const name of spec.derived ?? []) expect(table![name]!.derived, `${spec.kind}.${name}`).toBe(true);
    }
  });

  it('declares no flag and no field name inline in any family file: every name and flag comes from the contract', () => {
    for (const sources of Object.values(FAMILY_SOURCES)) {
      for (const path of [sources].flat()) {
        const source = withoutComments(readFileSync(new URL(path, import.meta.url), 'utf8'));
        expect(source.match(/\b(?:bookkeeping|derived|restricted|deadline)\s*:\s*(?:true|false)/g) ?? []).toEqual([]);
        expect(source).not.toMatch(/\bname\s*:\s*'/);
      }
    }
  });
});
