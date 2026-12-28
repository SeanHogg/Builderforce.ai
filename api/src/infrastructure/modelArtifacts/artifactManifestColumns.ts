/**
 * The ONE mapping between an `ArtifactManifest` and the `model_artifacts` row (3NF, migration 1422).
 *
 * The COLUMNS are the single source of format, architecture, base, adapter-of, license and
 * job and dataset ids. The stored `manifest` jsonb holds only what has no column — the file list, comparison requirement (and a
 * backfill marker) — so a fact is never written twice and can never disagree with itself. The
 * manifest a read returns is DERIVED here, from the columns plus the stored file list.
 */
import { artifactBaseOf, type ArtifactFile, type ArtifactFormat, type ArtifactManifest, type ArtifactProvenance } from '@builderforce/model-artifact';
import type { modelArtifacts } from '../database/schema';

type Row = typeof modelArtifacts.$inferSelect;

/** What the `manifest` column holds: only the fields that have no column. */
export interface StoredManifest {
  files: ArtifactFile[];
  optimization?: true;
  /** Set by a migration backfill (`'1422'`); never by the API. */
  backfilledBy?: string;
}

/** The jsonb to store for `manifest` — nothing a column already holds. */
export function storedManifestOf(manifest: Pick<ArtifactManifest, 'files'> & Partial<Pick<ArtifactManifest, 'provenance'>>): StoredManifest {
  return { files: manifest.files, ...(manifest.provenance?.optimization ? { optimization: true as const } : {}) };
}

function provenanceOf(row: Pick<Row, 'sourceJobId' | 'sourceDatasetId' | 'datasetDigest'>): ArtifactProvenance {
  return {
    ...(row.sourceJobId ? { jobId: row.sourceJobId } : {}),
    ...(row.sourceDatasetId ? { datasetId: row.sourceDatasetId } : {}),
    ...(row.datasetDigest ? { datasetDigest: row.datasetDigest } : {}),
  };
}

/** The `ArtifactManifest` of a row: the columns, plus the stored file list. */
export function manifestFromColumns(row: Row): ArtifactManifest {
  const stored = (row.manifest ?? {}) as Partial<StoredManifest>;
  const base = artifactBaseOf(row);
  return {
    id: row.id,
    tenantId: row.tenantId,
    format: row.format as ArtifactFormat,
    architecture: row.architecture ?? '',
    ...(base ? { base } : {}),
    ...(row.adapterOf ? { adapterOf: row.adapterOf } : {}),
    files: Array.isArray(stored.files) ? stored.files : [],
    license: row.license ?? '',
    provenance: { ...provenanceOf(row), ...(stored.optimization === true ? { optimization: true as const } : {}) },
  };
}
