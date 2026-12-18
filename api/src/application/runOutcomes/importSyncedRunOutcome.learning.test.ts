/**
 * MEM-07 at the synced run-outcome import: a WRITTEN record of a project is handed to the
 * outcome learning (which learns it only when CI verified it).
 */
import { describe, expect, it, vi } from 'vitest';
import { ctx, destination, event, stores } from '../sync/importers/__fixtures__/importerHarness';
import { RECORD_ID, record, RUN_ID } from '../../domain/runOutcomes/__fixtures__/runOutcomeRecord';
import { importSyncedRunOutcome, type SyncRunOutcomeStore } from './importSyncedRunOutcome';

const send = () => event({ entityType: 'run-outcome', operation: 'create', payload: record(), clientEntityId: RECORD_ID });
const inProject = () => ctx({ destination: { ...destination, projectId: 'p-1' } as never, resolveProjectId: async () => 3 });

function store(ok = true) {
  const learn = vi.fn(async () => undefined);
  const s: SyncRunOutcomeStore = { write: async () => (ok ? { ok: true } : { ok: false, detail: 'run_features_frozen' }), learn };
  return { s, learn };
}

describe('importSyncedRunOutcome → outcome learning', () => {
  it('regression: a written record of a project is handed to the learning, in the event’s tenant and project', async () => {
    const { s, learn } = store();
    expect(await importSyncedRunOutcome(send(), inProject(), stores(), s)).toMatchObject({ status: 'applied' });
    expect(learn).toHaveBeenCalledTimes(1);
    expect(learn).toHaveBeenCalledWith(7, 3, expect.objectContaining({ runId: RUN_ID }));
  });

  it('regression: a record with no project, or one the store refused, learns nothing', async () => {
    const unbound = store();
    await importSyncedRunOutcome(send(), ctx(), stores(), unbound.s);
    expect(unbound.learn).not.toHaveBeenCalled();

    const refused = store(false);
    await importSyncedRunOutcome(send(), inProject(), stores(), refused.s);
    expect(refused.learn).not.toHaveBeenCalled();
  });
});
