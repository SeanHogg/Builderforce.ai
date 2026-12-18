/**
 * A person's handler save / delete (the handler authoring API) — `saveHandler` /
 * `removeHandler`, followed by bringing the conversion-owned collections in line with
 * the handlers now live (round 7, M6).
 *
 * Without it the collections followed the handlers only on Apply and on publish: a
 * person who deleted the converted write route kept its collection open to writes, and
 * one who added a handler writing a conversion collection found it closed, until the
 * next publish. The collection sync is best-effort — the handler write already
 * succeeded — and a failure is REPORTED (`ensureConversionCollectionsQuietly`), never
 * silently dropped.
 *
 * Conversion's own batch (`applyServerConversion`) writes through the raw functions
 * (`service.canvasStore`) and runs the authoritative `ensureConversionCollections` once
 * after the whole batch, instead of once per handler.
 */

import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { removeHandler, saveHandler, type HandlerWriteResult } from '../index';
import { ensureConversionCollectionsQuietly } from './collections';

export interface HandlerWriteScope {
  env: Env;
  db: Db;
  bucket: R2Bucket;
  tenantId: number;
  projectId: number;
}

/** {@link saveHandler}, then the collection sync when the handler was written. */
export async function saveProjectHandler(scope: HandlerWriteScope, name: string, document: unknown): Promise<HandlerWriteResult> {
  const saved = await saveHandler(scope.env, scope.bucket, scope.projectId, name, document);
  if (saved.ok) await ensureConversionCollectionsQuietly(scope);
  return saved;
}

/** {@link removeHandler}, then the collection sync when the name was valid. */
export async function removeProjectHandler(scope: HandlerWriteScope, name: string): Promise<boolean> {
  const removed = await removeHandler(scope.env, scope.bucket, scope.projectId, name);
  if (removed) await ensureConversionCollectionsQuietly(scope);
  return removed;
}
