import { describe, expect, it } from 'vitest';
import { catalogById } from './catalogIndex';

describe('catalogById', () => {
  const catalog = [{ id: 'a', tier: 'FREE' }, { id: 'b', tier: 'PREMIUM' }] as const;

  it('indexes every entry by its id', () => {
    const index = catalogById(catalog);
    expect(index.size).toBe(2);
    expect(index.get('b')?.tier).toBe('PREMIUM');
  });

  it('answers undefined for an id the catalog does not list', () => {
    expect(catalogById(catalog).get('zzz')).toBeUndefined();
  });
});
