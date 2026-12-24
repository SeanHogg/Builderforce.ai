/**
 * Drizzle implementation of the `OwnModelSpanSink` port: one `telemetry_spans` row per span,
 * through the same row mapping as the HTTP ingest (`application/telemetry/telemetrySpanRow.ts`).
 */
import type { OwnModelSpan } from '@builderforce/model-artifact';
import type { Db } from '../database/connection';
import { telemetrySpans } from '../database/schema';
import { telemetrySpanRow } from '../../application/telemetry/telemetrySpanRow';
import type { OwnModelSpanSink } from '../../application/modelArtifacts/ownModelSpanSink';

export class OwnModelSpanDbSink implements OwnModelSpanSink {
  constructor(private readonly db: Db) {}

  async write(tenantId: number, span: OwnModelSpan): Promise<void> {
    await this.db.insert(telemetrySpans).values(telemetrySpanRow(tenantId, null, span, new Date()));
  }
}
