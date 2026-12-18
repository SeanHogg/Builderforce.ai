/**
 * The raw documents of a project's handlers, by name — the ONE read of `handlers/`
 * conversion does. `readServerHandlerDocuments` (the `srv-` ones, what conversion may
 * own) is used by the conversion handler store (`service.canvasStore`) and by the
 * collections conversion keeps (`collections.ensureConversionCollections`), so the two
 * can never disagree about which handlers are live; the collections also read EVERY
 * handler, since a person's own handler may write a conversion-owned collection (L7).
 */

import { listWorkspaceFiles } from '../../ide/workspaceStore';
import { HANDLERS_DIR, handlerNameFromPath } from '../handlerSpec';
import { readHandlerDocument } from '../index';
import { SERVER_HANDLER_PREFIX } from './types';

/** Every handler document whose name starts with `prefix` (all of them by default). */
export async function readHandlerDocuments(bucket: R2Bucket, projectId: number, prefix = ''): Promise<Map<string, Record<string, unknown>>> {
  const names = (await listWorkspaceFiles(bucket, projectId))
    .map((f) => f.path)
    .filter((p) => p.startsWith(`${HANDLERS_DIR}${prefix}`) && p.endsWith('.json'))
    .map(handlerNameFromPath);
  const docs = new Map<string, Record<string, unknown>>();
  await Promise.all(names.map(async (name) => {
    const doc = await readHandlerDocument(bucket, projectId, name);
    if (doc && typeof doc === 'object' && !Array.isArray(doc)) docs.set(name, doc as Record<string, unknown>);
  }));
  return docs;
}

export function readServerHandlerDocuments(bucket: R2Bucket, projectId: number): Promise<Map<string, Record<string, unknown>>> {
  return readHandlerDocuments(bucket, projectId, SERVER_HANDLER_PREFIX);
}
