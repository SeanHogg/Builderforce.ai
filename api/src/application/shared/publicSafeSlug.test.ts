import { describe, expect, it } from 'vitest';
import { marketplacePersonas, promptLibraryEntries } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import { decollidedPublicSlug, publicSafeSlug, type PublicSlugTable } from './publicSafeSlug';

const PROMPTS: PublicSlugTable = {
  table: promptLibraryEntries,
  idColumn: promptLibraryEntries.id,
  slugColumn: promptLibraryEntries.slug,
  visibilityColumn: promptLibraryEntries.visibility,
};
const PERSONAS: PublicSlugTable = {
  table: marketplacePersonas,
  idColumn: marketplacePersonas.id,
  slugColumn: marketplacePersonas.slug,
  visibilityColumn: marketplacePersonas.visibility,
};

/** A select chain that records the table it was asked about and returns `rows`. */
function fakeDb(rows: Array<{ id: string }>) {
  const calls: { from: unknown[]; where: number } = { from: [], where: 0 };
  const db = {
    select: () => ({
      from: (table: unknown) => {
        calls.from.push(table);
        return {
          where: async () => {
            calls.where++;
            return rows;
          },
        };
      },
    }),
  } as unknown as Db;
  return { db, calls };
}

describe('decollidedPublicSlug', () => {
  it('suffixes with the first 6 chars of the row id, dashes stripped', () => {
    expect(decollidedPublicSlug('my-prompt', '1a-2b-3c-4d-5e')).toBe('my-prompt-1a2b3c');
  });

  it('suffixes with the timestamp when the row does not exist yet', () => {
    expect(decollidedPublicSlug('my-prompt', null, 1734480000000)).toBe('my-prompt-173448');
  });
});

describe('publicSafeSlug', () => {
  it('keeps the base slug when no other public row holds it', async () => {
    const { db, calls } = fakeDb([]);
    await expect(publicSafeSlug(db, PROMPTS, 'hello', null)).resolves.toBe('hello');
    expect(calls.from).toEqual([promptLibraryEntries]);
  });

  it('de-collides with the row id when re-publishing over a clash', async () => {
    const { db } = fakeDb([{ id: 'other' }]);
    await expect(publicSafeSlug(db, PROMPTS, 'hello', 'abcd-ef12-3456')).resolves.toBe('hello-abcdef');
  });

  it('regression: persona and prompt catalogs share ONE policy, each querying its own table', async () => {
    const prompts = fakeDb([{ id: 'x' }]);
    const personas = fakeDb([{ id: 'y' }]);
    const id = '0f0f0f0f-aaaa-bbbb-cccc-dddddddddddd';
    const fromPrompts = await publicSafeSlug(prompts.db, PROMPTS, 'coach', id);
    const fromPersonas = await publicSafeSlug(personas.db, PERSONAS, 'coach', id);
    expect(fromPrompts).toBe('coach-0f0f0f');
    expect(fromPersonas).toBe(fromPrompts);
    expect(prompts.calls.from).toEqual([promptLibraryEntries]);
    expect(personas.calls.from).toEqual([marketplacePersonas]);
  });
});
