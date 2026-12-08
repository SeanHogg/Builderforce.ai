/**
 * Swept sync receipt-journal relations (migration 1247). Domain rows are normally
 * excluded from the registry; this is the exception. A purge is NOT an idempotent
 * replay: after sync_events is purged, the same event id is a NEW event, not a silent
 * duplicate. sync_records and sync_entity_mappings are not registered — they are not
 * disposable. Neither window declares a pressure floor: shortening it would turn a
 * replay into a new accept.
 */
import { lt } from 'drizzle-orm';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { boundedDelete } from './boundedPurge';
import { SYNC_CHANGE_RETENTION_DAYS, SYNC_EVENT_RETENTION_DAYS } from '../../domain/sync/syncRetention';
import type { SweptTable } from './sweptTableTypes';
import { syncChanges, syncEvents } from '../../infrastructure/database/schema';

export const SYNC_SWEPT_TABLES: readonly SweptTable[] = [
  {
    relation: 'sync_events',
    connections: ['primary'],
    retentionDays: SYNC_EVENT_RETENTION_DAYS,
    rationale:
      'Sync receipt journal (migration 1247, 90 days). A purge is NOT an idempotent replay: after sync_events is purged, the same event id is a NEW event, not a silent duplicate. Uniqueness of (tenant, device, event) holds only while the receipt row still exists.',
    purge: (db, cutoff) => boundedDelete(db, syncEvents, acrossTenants(syncEvents, 'scheduled_sweep', lt(syncEvents.receivedAt, cutoff))),
  },
  {
    relation: 'sync_changes',
    connections: ['primary'],
    retentionDays: SYNC_CHANGE_RETENTION_DAYS,
    rationale:
      'Sync delta log (migration 1247, 30 days). A purge is NOT an idempotent replay: after sync_events is purged, the same event id is a NEW event, not a silent duplicate. This change log is only the pull-cursor window; deleting it does not restore event-id uniqueness, and a cursor older than the window must resnapshot.',
    purge: (db, cutoff) => boundedDelete(db, syncChanges, acrossTenants(syncChanges, 'scheduled_sweep', lt(syncChanges.recordedAt, cutoff))),
  },
];
