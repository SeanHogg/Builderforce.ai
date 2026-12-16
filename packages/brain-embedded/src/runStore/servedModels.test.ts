import { beforeEach, describe, expect, it } from 'vitest';
import { resetBrainRunStore } from './runControl';
import { getCell } from './runCells';
import { servedModelsOf } from './servedModels';

beforeEach(() => resetBrainRunStore());

describe('servedModelsOf', () => {
  it('reads the models that served the run, deduped, and nothing for an unknown run', () => {
    const c = getCell(7701);
    c.codeModel = 'vendor/writer';
    c.lastServedModel = 'vendor/writer';
    c.runUsage.model = 'vendor/other';
    c.authorModels.add('vendor/author');
    expect(servedModelsOf(7701).sort()).toEqual(['vendor/author', 'vendor/other', 'vendor/writer']);
    expect(servedModelsOf(7799)).toEqual([]);
  });
});
