import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { loadPilotConsole, loadQueueConsole } from './adminProofConsoles';

// The fake double is a single database; the apps/primary split is not under test here.
vi.mock('../ide/appsDatabase', () => ({ appsDatabaseOf: (db: unknown) => db }));

describe('regression: the admin proof consoles read only realization-built collections (SEC-G021)', () => {
  it('returns nothing, and never touches site records, when no wizard-of-oz realization built a project', async () => {
    // First query = realizations of the target. Empty ⇒ a tenant's own `requests` collection is not reachable.
    const db = fakeDb([[]]);
    const view = await loadQueueConsole(db as never, Date.now());
    expect(view.rows).toEqual([]);
    expect(db.calls).toHaveLength(1);
  });

  it('returns nothing for the pilot console when no pilot realization built a project', async () => {
    const db = fakeDb([[]]);
    const view = await loadPilotConsole(db as never);
    expect(view.rows).toEqual([]);
    expect(db.calls).toHaveLength(1);
  });

  it('reads site records only after a realization supplies the project scope', async () => {
    const db = fakeDb([[{ tenantId: 7, projectId: 3 }], [], []]);
    await loadQueueConsole(db as never, Date.now());
    expect(db.calls.length).toBeGreaterThanOrEqual(2);
  });
});
