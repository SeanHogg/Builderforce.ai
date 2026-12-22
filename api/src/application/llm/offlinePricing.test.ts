import { expect, it, vi } from 'vitest';
import { snapshotPriceBook } from '@builderforce/model-catalog';
import type { Env } from '../../env';
import { loadPriceBook } from './catalogView';
import * as catalog from './modelCatalog';

it('prices offline without invoking the catalog transport', async () => {
  const read = vi.spyOn(catalog, 'getCatalogCached').mockResolvedValue([]);
  try {
    expect(await loadPriceBook({ MODEL_PRICE_SOURCE: 'snapshot' } as Env)).toBe(snapshotPriceBook());
    expect(read).not.toHaveBeenCalled();
    await loadPriceBook({} as Env);
    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    read.mockRestore();
  }
});
