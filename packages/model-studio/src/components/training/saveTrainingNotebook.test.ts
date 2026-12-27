import { describe, expect, it, vi } from 'vitest';
import { createTrainingApi } from '../../client/trainingApi';
import { makeTestHost } from '../../testing/testHost.test-util';
import { saveTrainingNotebook } from './saveTrainingNotebook';

describe('optimization notebook delivery', () => {
  const options = { active: () => true, unavailable: 'update API' };
  it('regression: rejects a legacy notebook before saving and uses an explicit opt-in query', async () => {
    const stream = vi.fn().mockResolvedValue(Response.json({ cells: [{ id: 'bf-train', cell_type: 'code' }] }));
    const api = createTrainingApi({ stream, json: vi.fn(), text: vi.fn(), reportError: vi.fn() });
    const files = makeTestHost().files;
    const save = vi.spyOn(files, 'saveBlob');
    await expect(saveTrainingNotebook(api, files, 'job', [], options)).rejects.toThrow('update API');
    expect(stream).toHaveBeenCalledWith('/api/ide/training/job/notebook?optimization=1');
    expect(save).not.toHaveBeenCalled();
  });

  it('does not save a late response after the project closes', async () => {
    const cells = ['bf-check-splits', 'bf-compare', 'bf-optimization-report'].map(id => ({ cell_type: 'code', id }));
    const client = { trainingNotebook: async () => Response.json({ cells }) };
    const files = makeTestHost().files;
    const save = vi.spyOn(files, 'saveBlob');
    await saveTrainingNotebook(client, files, 'job', [], { ...options, active: () => false });
    expect(save).not.toHaveBeenCalled();
  });
});
