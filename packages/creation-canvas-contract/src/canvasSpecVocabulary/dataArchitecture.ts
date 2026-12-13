/**
 * The data-architecture kinds' fields and flags. Authored fields (Brain MAY write) come first, then `derived` ones (a generator writes,
 * Brain only reads): `ddl` and `mermaid` are renderings of `dataModel` and `issues` is the validator's verdict on it.
 * See `frontend/src/lib/dataArchitectureObjects.ts` for the labels, icons, seeds and actions.
 */
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

export type DataArchitectureSpecKind = 'datasource' | 'erd' | 'dataContract' | 'dataQuality' | 'metric' | 'lineage';

export const DATA_ARCHITECTURE_SPEC_FLAGS: Readonly<Record<DataArchitectureSpecKind, SpecKindFlags>> = {
  // `connectionId` binds a source to a real integration credential and is set by the connect flow, never asserted by a patch.
  datasource: {
    sql: F.none, tables: F.none, relationships: F.none, scanned: F.none, summary: F.none, columns: F.none, rows: F.none, rowCount: F.none, sampleRows: F.none,
    fetchedAt: F.none, lineage: F.none, producedAt: F.none,
    connectionId: F.derived, provider: F.derived, providerLabel: F.derived,
  },
  erd: { dataModel: F.none, dialect: F.none, notes: F.none, summary: F.none, sources: F.none, sourceObjectId: F.none, ddl: F.derived, mermaid: F.derived, issues: F.derived },
  dataContract: { dataContract: F.none, violations: F.none, verdict: F.none, summary: F.none, sourceDatasetId: F.none, fetchedAt: F.none },
  dataQuality: { checks: F.none, results: F.none, verdict: F.none, score: F.none, summary: F.none, sourceDatasetId: F.none, lastRunAt: F.none },
  // The DEFINITION of a number, not a reading of one; `value`/`series` are the last evaluation, written by the compute action.
  metric: { definition: F.none, sourceObjectId: F.none, value: F.none, series: F.none, summary: F.none, fetchedAt: F.none, lineage: F.none, producedAt: F.none },
  lineage: { lineageNodes: F.none, lineageEdges: F.none, staleDerivatives: F.none, summary: F.none, focusObjectId: F.none },
};
